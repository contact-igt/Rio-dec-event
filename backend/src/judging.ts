import { Router, json, type RequestHandler } from "express";
import { createAdminAccount, type StaffIdentity } from "./admin-auth.js";
import { Prisma, type PrismaClient } from "./generated/prisma/client.js";
import { shortSubmissionId, submissionLookup } from "./submission-reference.js";
import { approvedScores, latestAmendment, writeAmendment } from "./result-amendments.js";

export const scale = "weighted-tenths-v1";
export const rubric = [
  { key: "creativity", label: "Creativity and Originality", weight: 25 },
  { key: "precision", label: "Precision and Neatness", weight: 25 },
  { key: "symmetry", label: "Symmetry and Balance", weight: 20 },
  { key: "skill", label: "Complexity and Skill", weight: 15 },
  { key: "appeal", label: "Overall Visual Appeal", weight: 15 },
] as const;

const judgeSelect = { id: true, name: true, email: true, active: true } as const;
const scoreSelect = { judgeId: true, marks: true, total: true, comments: true, finalizedAt: true, updatedAt: true, version: true } as const;
const entrySelect = { id: true, publicId: true, roundId: true, slot: true, participant: { select: { publicId: true } }, round: { select: { number: true } } } as const;
const judgeId = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const staffFrom = (response: import("express").Response) => response.locals.staff as StaffIdentity;
const problem = (response: import("express").Response, status: number, code: string) => response.status(status).json({ code });

class JudgingConflict extends Error {
  constructor(readonly status: number, readonly code: string) { super(code); }
}

export function judgeAuthentication(db: PrismaClient) {
  return {
    async account(email: string) {
      const judge = await db.judge.findUnique({ where: { email }, select: { id: true, active: true, sessionVersion: true, salt: true, passwordHash: true } });
      if (!judge?.active || !/^[a-f0-9]{32}$/.test(judge.salt) || !/^[a-f0-9]{128}$/.test(judge.passwordHash)) return null;
      return { email, id: judge.id, version: judge.sessionVersion, salt: Buffer.from(judge.salt, "hex"), hash: Buffer.from(judge.passwordHash, "hex") };
    },
    async active(id: string, version: number) {
      return Boolean(await db.judge.findFirst({ where: { id, active: true, sessionVersion: version }, select: { id: true } }));
    },
  };
}

export function judgeReadScope(db: PrismaClient): RequestHandler {
  return async (request, response, next) => {
    const staff = staffFrom(response);
    if (staff.role === "JUDGE") {
      if (!/^\/(participants|rounds|submissions)(\/|$)/.test(request.path) || request.method !== "GET") {
        return problem(response, 403, "FORBIDDEN");
      }
      const [assignments, finalized] = await Promise.all([
        db.judgingAssignment.findMany({ where: { judgeId: staff.id }, select: { roundId: true } }),
        request.path === "/submissions" ? db.judgeScore.findMany({ where: { judgeId: staff.id, finalizedAt: { not: null } }, select: { submissionId: true } }) : [],
      ]);
      response.locals.judgeScope = { rounds: assignments.map(({ roundId }) => roundId), finalized: finalized.map(({ submissionId }) => submissionId) };
    }
    next();
  };
}

async function lockWeek(db: Prisma.TransactionClient, roundId: string) {
  await db.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`rio-judging-week:${roundId}`}, 0))::text AS locked`;
}

function scoreInput(input: unknown) {
  if (!input || typeof input !== "object") return undefined;
  const { scale: inputScale, marks, comments, finalize, version } = input as Record<string, unknown>;
  if (inputScale !== scale || !marks || typeof marks !== "object" || Array.isArray(marks) || Object.keys(marks).length !== rubric.length ||
      typeof comments !== "string" || comments.length > 2000 || comments.includes("\0") || typeof finalize !== "boolean" ||
      typeof version !== "number" || !Number.isSafeInteger(version) || version < 0) return undefined;
  const criteria: Record<string, number | null> = {};
  let weighted = 0;
  for (const criterion of rubric) {
    const value = (marks as Record<string, unknown>)[criterion.key];
    if (value === null && !finalize) {
      criteria[criterion.key] = null;
      continue;
    }
    if (typeof value !== "number" || !Number.isInteger(value) || value < 0 || value > 100) return undefined;
    criteria[criterion.key] = value;
    weighted += value * criterion.weight;
  }
  return { marks: { scale, criteria }, comments: comments.trim(), finalize, version,
    total: new Prisma.Decimal(weighted).div(100) };
}

function displayScore({ marks, total, ...rest }: Prisma.JudgeScoreGetPayload<{ select: typeof scoreSelect }>) {
  const stored = marks as Record<string, Prisma.JsonValue>;
  const weighted = stored.scale === scale;
  const criteria = weighted ? stored.criteria as Record<string, Prisma.JsonValue> : stored;
  return { ...rest, legacy: !weighted, total: total.div(10).toNumber(), marks: Object.fromEntries(rubric.map(({ key, weight }) => {
    const mark = criteria[key];
    return [key, typeof mark === "number" ? weighted ? mark / 10 : mark * 10 / weight : null];
  })) };
}

function scoreSummary(required: number, scores: { total: Prisma.Decimal; finalizedAt: Date | null }[]) {
  const finalized = scores.filter(({ finalizedAt }) => finalizedAt !== null);
  const sum = finalized.reduce((total, score) => total + score.total.mul(100).toNumber(), 0);
  const average = finalized.length ? sum / (finalized.length * 1000) : null;
  return { required, completed: finalized.length, pending: required - finalized.length, average,
    status: required === 0 ? "UNASSIGNED" : finalized.length === required ? "FINAL" : "PROVISIONAL",
    sum };
}

export function judgingApi(db: PrismaClient, adminEmail: string, candidateEmail?: string, corrections = false, reviewSafeguards = false) {
  const router = Router();
  const admin: RequestHandler = (_request, response, next) => staffFrom(response).role === "ADMIN" ? next() : problem(response, 403, "FORBIDDEN");
  const body = json({ limit: "8kb", inflate: false });
  router.get("/judges", admin, async (_request, response) => response.json({
    rows: await db.judge.findMany({ select: judgeSelect, orderBy: [{ name: "asc" }, { id: "asc" }] }),
  }));
  router.post("/judges", admin, body, async (request, response) => {
    const { name, email, password, confirmPassword, active } = request.body ?? {};
    if (typeof name !== "string" || !name.trim() || name.length > 120 || name.includes("\0") ||
        typeof email !== "string" || email.includes("\0") || [adminEmail, candidateEmail].includes(email.trim().toLowerCase()) ||
        typeof password !== "string" || password !== confirmPassword || typeof active !== "boolean") return problem(response, 422, "INVALID_JUDGE");
    const account = await createAdminAccount(email, password).catch(() => null);
    if (!account) return problem(response, 422, "INVALID_JUDGE");
    const created = await db.judge.create({ data: { name: name.trim(), email: account.email, active,
      salt: account.salt.toString("hex"), passwordHash: account.hash.toString("hex") }, select: judgeSelect });
    return response.status(201).json(created);
  });
  router.post("/judges/:id", admin, body, async (request, response) => {
    const { id } = request.params;
    const { action, active, password, confirmPassword } = request.body ?? {};
    if (typeof id !== "string" || !judgeId.test(id)) return problem(response, 404, "NOT_FOUND");
    if (action === "status" && typeof active === "boolean") {
      return response.json(await db.judge.update({ where: { id }, data: { active, sessionVersion: { increment: 1 } }, select: judgeSelect }));
    }
    if (action !== "password" || typeof password !== "string" || password !== confirmPassword) return problem(response, 422, "INVALID_JUDGE");
    const account = await createAdminAccount(adminEmail, password).catch(() => null);
    if (!account) return problem(response, 422, "INVALID_JUDGE");
    return response.json(await db.judge.update({ where: { id }, data: { salt: account.salt.toString("hex"),
      passwordHash: account.hash.toString("hex"), sessionVersion: { increment: 1 } }, select: judgeSelect }));
  });

  function weekFor(number: string | string[]) {
    return typeof number === "string" && /^[1-3]$/.test(number) ? db.round.findUnique({ where: { number: Number(number) }, select: { id: true } }) : null;
  }
  router.post("/judging/weeks/:week", admin, body, async (request, response) => {
    const round = await weekFor(request.params.week);
    if (!round) return problem(response, 404, "NOT_FOUND");
    const { judgeIds, reassign } = request.body ?? {};
    if (reviewSafeguards && reassign && typeof reassign === "object") {
      const { from, to, reason } = reassign as Record<string, unknown>;
      if (typeof from !== "string" || !judgeId.test(from) || typeof to !== "string" || !judgeId.test(to) ||
          from === to || typeof reason !== "string" || reason.trim().length < 10 || reason.trim().length > 1000 || reason.includes("\0")) {
        return problem(response, 422, "INVALID_REASSIGNMENT");
      }
      await db.$transaction(async (tx) => {
        await lockWeek(tx, round.id);
        const publication = await tx.weeklyPublication.findUnique({ where: { roundId: round.id }, select: { state: true } });
        if (publication?.state === "PUBLISHED") throw new JudgingConflict(409, "RESULT_PUBLISHED");
        const judges = await tx.$queryRaw<{ id: string; active: boolean }[]>`SELECT id,active FROM public.judges
          WHERE id IN (${from}::uuid,${to}::uuid) ORDER BY id FOR UPDATE`;
        if (!judges.some((judge) => judge.id === from && !judge.active) || !judges.some((judge) => judge.id === to && judge.active)) {
          throw new JudgingConflict(409, "REASSIGNMENT_STATUS_CHANGED");
        }
        const assignments = await tx.judgingAssignment.findMany({ where: { roundId: round.id, judgeId: { in: [from, to] } } });
        if (assignments.length !== 1 || assignments[0].judgeId !== from) throw new JudgingConflict(409, "ROSTER_CHANGED");
        if (await tx.judgeScore.count({ where: { judgeId: from, finalizedAt: { not: null }, submission: { roundId: round.id } } })) {
          throw new JudgingConflict(409, "REASSIGNMENT_FINALIZED");
        }
        await tx.judgingAssignment.delete({ where: { roundId_judgeId: { roundId: round.id, judgeId: from } } });
        await tx.judgingAssignment.create({ data: { roundId: round.id, judgeId: to } });
        await tx.$executeRaw`INSERT INTO public.judge_reassignments (round_id,previous_judge_id,replacement_judge_id,assigned_by,reason)
          VALUES (${round.id}::uuid,${from}::uuid,${to}::uuid,${staffFrom(response).email},${reason.trim()})`;
        if (publication) await tx.weeklyPublication.update({ where: { roundId: round.id }, data: {
          state: "DRAFT", winners: [], resolution: "", approvedBy: null, version: { increment: 1 },
        } });
      });
      return response.status(204).end();
    }
    if (!Array.isArray(judgeIds) || judgeIds.length === 0 || judgeIds.length > 50 || new Set(judgeIds).size !== judgeIds.length ||
        judgeIds.some((id) => typeof id !== "string" || !judgeId.test(id))) return problem(response, 422, "INVALID_ROSTER");
    await db.$transaction(async (tx) => {
      await lockWeek(tx, round.id);
      const week = await tx.judgingWeek.findUnique({ where: { roundId: round.id } });
      if (week?.lockedAt) throw new JudgingConflict(409, "ROSTER_LOCKED");
      const judges = await tx.judge.count({ where: { id: { in: judgeIds }, active: true } });
      if (judges !== judgeIds.length) throw new JudgingConflict(422, "INVALID_ROSTER");
      if (!week) await tx.judgingWeek.create({ data: { roundId: round.id } });
      await tx.judgingAssignment.deleteMany({ where: { roundId: round.id } });
      await tx.judgingAssignment.createMany({ data: judgeIds.map((id) => ({ roundId: round.id, judgeId: id })) });
    });
    return response.status(204).end();
  });
  router.get("/judging/weeks/:week", admin, async (request, response) => {
    const round = await weekFor(request.params.week);
    if (!round) return problem(response, 404, "NOT_FOUND");
    const { week, entries, published } = await db.$transaction(async (tx) => {
      const week = await tx.judgingWeek.findUnique({ where: { roundId: round.id }, include: { assignments: {
        select: { judgeId: true, judge: { select: { name: true, active: true } } },
      } } });
      const ids = week?.assignments.map(({ judgeId }) => judgeId) ?? [];
      const entries = await tx.submission.findMany({ where: { roundId: round.id, status: "SUBMITTED" }, select: {
        ...entrySelect, judgeScores: { where: { judgeId: { in: ids } }, select: { id: true, judgeId: true, total: true, finalizedAt: true } },
      } });
      const publication = corrections ? await tx.weeklyPublication.findUnique({ where: { roundId: round.id }, select: { state: true } }) : null;
      const overrides = reviewSafeguards ? await approvedScores(tx, round.id) : undefined;
      return { week, entries: entries.map((entry) => ({ ...entry,
        judgeScores: entry.judgeScores.map((score) => ({ ...score, ...overrides?.get(score.id) })) })), published: publication?.state === "PUBLISHED" };
    }, { isolationLevel: "RepeatableRead" });
    const count = week?.assignments.length ?? 0;
    const scores = entries.map((entry) => ({ publicId: entry.publicId,
      submissionId: shortSubmissionId(entry.participant.publicId, entry.round.number, entry.slot),
      participantId: entry.participant.publicId, ...scoreSummary(count, entry.judgeScores) }));
    const best = new Map<string, number>();
    for (const entry of scores) if (entry.status === "FINAL") best.set(entry.participantId, Math.max(best.get(entry.participantId) ?? -1, entry.sum));
    return response.json({ scale, locked: Boolean(week?.lockedAt), judgeIds: week?.assignments.map(({ judgeId }) => judgeId) ?? [],
      ...(reviewSafeguards ? { missingJudges: (week?.assignments ?? []).map(({ judgeId, judge }) => {
        const missing = entries.filter(({ judgeScores }) => !judgeScores.some((score) => score.judgeId === judgeId && score.finalizedAt)).length;
        return { id: judgeId, name: judge.name, active: judge.active, missing, canReplace: !published && !judge.active && missing === entries.length };
      }) } : {}),
      rows: scores.map(({ sum, ...entry }) => ({ ...entry, highest: entry.status === "FINAL" && best.get(entry.participantId) === sum })) });
  });

  router.get("/judging/entries/:reference", async (request, response) => {
    const lookup = typeof request.params.reference === "string" ? submissionLookup(request.params.reference) : undefined;
    if (!lookup) return problem(response, 404, "NOT_FOUND");
    const staff = staffFrom(response);
    const result = await db.$transaction(async (tx) => {
      const entry = await tx.submission.findFirst({ where: { ...lookup, status: "SUBMITTED" }, select: entrySelect });
      if (!entry) throw new JudgingConflict(404, "NOT_FOUND");
      if (staff.role === "JUDGE") {
        const assigned = await tx.judgingAssignment.findUnique({ where: { roundId_judgeId: { roundId: entry.roundId, judgeId: staff.id } } });
        if (!assigned) throw new JudgingConflict(404, "NOT_FOUND");
        const mine = await tx.judgeScore.findUnique({ where: { submissionId_judgeId: { submissionId: entry.id, judgeId: staff.id } }, select: scoreSelect });
        const publication = corrections ? await tx.weeklyPublication.findUnique({ where: { roundId: entry.roundId }, select: { state: true } }) : null;
        return { scale, rubric, mine: mine ? displayScore(mine) : null,
          ...(corrections ? { canEditFinalized: Boolean(mine?.finalizedAt) && publication?.state !== "PUBLISHED" } : {}) };
      }
      const roster = await tx.judgingAssignment.findMany({ where: { roundId: entry.roundId }, select: { judgeId: true, judge: { select: { name: true } } } });
      const overrides = reviewSafeguards ? await approvedScores(tx, entry.roundId) : undefined;
      const originals = await tx.judgeScore.findMany({ where: { submissionId: entry.id, judgeId: { in: roster.map((judge) => judge.judgeId) } }, select: { id: true, ...scoreSelect } });
      const scores = originals.map(({ id, ...score }) => ({ ...score, ...overrides?.get(id) }));
      const { sum: _sum, ...summary } = scoreSummary(roster.length, scores);
      const publication = corrections ? await tx.weeklyPublication.findUnique({ where: { roundId: entry.roundId }, select: { state: true } }) : null;
      const audit = reviewSafeguards && publication?.state === "PUBLISHED"
        ? await tx.$queryRaw<{ id: string; judgeId: string; proposedBy: string; reason: string; approvedBy: string | null; total: Prisma.Decimal; marks: Prisma.JsonValue }[]>`
          SELECT a.id,s.judge_id AS "judgeId",a.proposed_by AS "proposedBy",a.reason,a.approved_by AS "approvedBy",a.total,a.marks
          FROM public.published_score_amendments a JOIN public.judge_scores s ON s.id=a.score_id
          WHERE s.submission_id=${entry.id}::uuid ORDER BY a.proposed_at DESC LIMIT 100`
        : undefined;
      return { scale, rubric, summary, ...(publication?.state === "PUBLISHED" ? { canRequestCorrection: true } : {}),
        ...(audit ? { corrections: audit.map(({ total, marks, ...record }) => ({ ...record, total: total.div(10).toNumber(),
          canApprove: !record.approvedBy, marks: (marks as { criteria: Record<string, number> }).criteria })) } : {}),
        judges: roster.map(({ judgeId: id, judge }) => {
        const score = scores.find((candidate) => candidate.judgeId === id);
        return { name: judge.name, score: score ? displayScore(score) : null };
      }) };
    }, { isolationLevel: "RepeatableRead" });
    return response.json(result);
  });
  if (corrections) router.post("/judging/entries/:reference/correction", body, async (request, response) => {
    const staff = staffFrom(response);
    if (staff.role !== "ADMIN") return problem(response, 403, "FORBIDDEN");
    const lookup = submissionLookup(String(request.params.reference));
    const { judgeId: targetJudge, reason, amendmentId, marks } = request.body ?? {};
    const approving = reviewSafeguards && typeof amendmentId === "string" && judgeId.test(amendmentId);
    const proposing = reviewSafeguards && marks !== undefined;
    const proposal = proposing ? scoreInput({ scale, marks, comments: "", finalize: true, version: 0 }) : undefined;
    if (!lookup || (!approving && (typeof targetJudge !== "string" || !judgeId.test(targetJudge) ||
        typeof reason !== "string" || reason.trim().length < 10 || reason.trim().length > 1000 || reason.includes("\0"))) ||
        (proposing && !proposal)) {
      return problem(response, 422, "INVALID_CORRECTION");
    }
    await db.$transaction(async (tx) => {
      const entry = await tx.submission.findFirst({ where: { ...lookup, status: "SUBMITTED" }, select: { id: true, roundId: true } });
      if (!entry) throw new JudgingConflict(404, "NOT_FOUND");
      await lockWeek(tx, entry.roundId);
      const publication = await tx.weeklyPublication.findUnique({ where: { roundId: entry.roundId }, select: { state: true, version: true } });
      if (publication?.state !== "PUBLISHED") throw new JudgingConflict(409, "RESULT_NOT_PUBLISHED");
      if (approving) {
        const updated = await tx.$executeRaw`UPDATE public.published_score_amendments a SET approved_by=${staff.email},approved_at=now()
          FROM public.judge_scores s WHERE a.id=${amendmentId}::uuid AND a.score_id=s.id AND s.submission_id=${entry.id}::uuid
            AND a.approved_at IS NULL`;
        if (!updated) throw new JudgingConflict(409, "AMENDMENT_NOT_APPROVABLE");
        const current = await latestAmendment(tx, entry.roundId);
        await writeAmendment(tx, entry.roundId, { version: (current?.version ?? publication.version) + 1, state: "DRAFT",
          winners: [], resolution: "", approvedBy: null });
        return;
      }
      const score = await tx.judgeScore.findUnique({ where: { submissionId_judgeId: { submissionId: entry.id, judgeId: targetJudge } },
        select: { id: true, version: true, finalizedAt: true } });
      if (!score?.finalizedAt) throw new JudgingConflict(404, "NOT_FOUND");
      if (proposal) {
        const inserted = await tx.$executeRaw`INSERT INTO public.published_score_amendments (round_id,score_id,proposed_by,reason,marks,total)
          VALUES (${entry.roundId}::uuid,${score.id}::uuid,${staff.email},${reason.trim()},${JSON.stringify(proposal.marks)}::jsonb,${proposal.total})
          ON CONFLICT (score_id) WHERE approved_at IS NULL DO NOTHING`;
        if (!inserted) throw new JudgingConflict(409, "AMENDMENT_ALREADY_PENDING");
        return;
      }
      await tx.$executeRaw`INSERT INTO public.published_score_correction_requests (round_id,score_id,score_version,requested_by,reason)
        VALUES (${entry.roundId}::uuid,${score.id}::uuid,${score.version},${staff.email},${reason.trim()}) ON CONFLICT (score_id,score_version) DO NOTHING`;
    });
    return response.status(202).json({ recorded: true });
  });
  router.post("/judging/entries/:reference", (request, response, next) => staffFrom(response).role === "JUDGE" ? next() : problem(response, 403, "FORBIDDEN"), body,
    async (request, response) => {
      const staff = staffFrom(response);
      if (staff.role !== "JUDGE") return problem(response, 403, "FORBIDDEN");
      const input = scoreInput(request.body);
      if (!input) return problem(response, 422, "INVALID_SCORE");
      const lookup = typeof request.params.reference === "string" ? submissionLookup(request.params.reference) : undefined;
      if (!lookup) return problem(response, 404, "NOT_FOUND");
      const score = await db.$transaction(async (tx) => {
        const entry = await tx.submission.findFirst({ where: { ...lookup, status: "SUBMITTED" }, select: { id: true, roundId: true } });
        if (!entry) throw new JudgingConflict(404, "NOT_FOUND");
        await lockWeek(tx, entry.roundId);
        const active = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM public.judges
          WHERE id = ${staff.id}::uuid AND active AND session_version = ${staff.version} FOR UPDATE`;
        if (!active.length) throw new JudgingConflict(401, "AUTH_REQUIRED");
        const assigned = await tx.judgingAssignment.findUnique({ where: { roundId_judgeId: { roundId: entry.roundId, judgeId: staff.id } } });
        if (!assigned) throw new JudgingConflict(404, "NOT_FOUND");
        const identity = { submissionId: entry.id, judgeId: staff.id };
        const previous = await tx.judgeScore.findUnique({ where: { submissionId_judgeId: identity }, select: { id: true, version: true, finalizedAt: true, marks: true } });
        if ((previous?.version ?? 0) !== input.version) throw new JudgingConflict(409, "SCORE_CHANGED");
        if (previous?.finalizedAt && !corrections) throw new JudgingConflict(409, "SCORE_FINALIZED");
        const reason = request.body?.reason;
        if (previous?.finalizedAt) {
          const publication = await tx.weeklyPublication.findUnique({ where: { roundId: entry.roundId }, select: { state: true } });
          if (publication?.state === "PUBLISHED") throw new JudgingConflict(409, "RESULT_PUBLISHED");
          if (!input.finalize || typeof reason !== "string" || reason.trim().length < 10 || reason.trim().length > 1000 || reason.includes("\0")) {
            throw new JudgingConflict(422, "REVISION_REASON_REQUIRED");
          }
          if (publication) await tx.weeklyPublication.update({ where: { roundId: entry.roundId }, data: {
            state: "DRAFT", winners: [], resolution: "", approvedBy: null, version: { increment: 1 },
          } });
        }
        const priorMarks = previous?.marks as Record<string, Prisma.JsonValue> | undefined;
        if (priorMarks && priorMarks.scale !== scale && rubric.some(({ key }) => input.marks.criteria[key] === null)) {
          throw new JudgingConflict(422, "LEGACY_MARKS_REQUIRED");
        }
        const now = new Date();
        await tx.judgingWeek.updateMany({ where: { roundId: entry.roundId, lockedAt: null }, data: { lockedAt: now } });
        const version = input.version + 1;
        const { marks, total, comments } = input;
        const data = { marks, total, comments, version, finalizedAt: input.finalize ? now : null };
        if (previous?.finalizedAt && typeof reason === "string") {
          await tx.$executeRaw`INSERT INTO public.judge_score_revisions (score_id,version,marks,total,comments,finalized,reason)
            VALUES (${previous.id}::uuid,${version},${JSON.stringify(marks)}::jsonb,${total},${comments},true,${reason.trim()})`;
        }
        const saved = previous
          ? await tx.judgeScore.update({ where: { id: previous.id }, data, select: { id: true, ...scoreSelect } })
          : await tx.judgeScore.create({ data: { ...identity, ...data }, select: { id: true, ...scoreSelect } });
        if (!previous?.finalizedAt) {
          await tx.judgeScoreRevision.create({ data: { scoreId: saved.id, marks, total, comments, version, finalized: input.finalize }, select: { scoreId: true } });
        }
        const { id: _id, ...result } = saved;
        return displayScore(result);
      });
      return response.json(score);
    });
  router.use(((error, _request, response, next) => {
    if (error instanceof JudgingConflict) return problem(response, error.status, error.code);
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") return problem(response, 409, "DUPLICATE_RECORD");
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2025") return problem(response, 404, "NOT_FOUND");
    next(error);
  }) satisfies import("express").ErrorRequestHandler);
  return router;
}
