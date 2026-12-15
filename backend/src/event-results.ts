import { Router, json } from "express";
import type { StaffIdentity } from "./admin-auth.js";
import type { Prisma, PrismaClient } from "./generated/prisma/client.js";
import { shortSubmissionId } from "./submission-reference.js";
import { revisedRubric, revisedScale, rubric, scale } from "./judging.js";
import { winnerCertificate } from "./winner-certificate.js";
import { approvedScores, latestAmendment, writeAmendment } from "./result-amendments.js";

export function eventPolicy(environment: NodeJS.ProcessEnv = process.env) {
  const count = environment.RIO_EVENT_WINNER_COUNT ?? "3";
  if (count !== undefined && !/^(?:[1-9]|1[0-9]|20)$/.test(count)) throw new Error("Invalid winner count");
  const certificates = environment.RIO_EVENT_CERTIFICATES ?? "disabled";
  if (certificates !== "disabled" && certificates !== "winners") throw new Error("Invalid certificate policy");
  const repeatWinners = environment.RIO_EVENT_REPEAT_WINNERS ?? "allow";
  if (repeatWinners !== null && repeatWinners !== "allow" && repeatWinners !== "disallow") throw new Error("Invalid repeat-winner policy");
  return { count: count === undefined ? null : Number(count), certificates, repeatWinners,
    publish: environment.RIO_EVENT_PUBLICATION_ENABLED === "true" };
}

type ResultDb = Prisma.TransactionClient;
type Ranked = { participantId: string; entryIds: string[]; sum: number; criteria: number[]; average: number; rank: number };
type Selection = { participantId: string; submissionId: string };
type Published = { week: number; roundId: string; winners: Selection[] };
type ScoreInput = { participantId: string; entryId: string; sum: number; criteria: number[] };

export function compareFinalized(a: Pick<Ranked, "sum" | "criteria">, b: Pick<Ranked, "sum" | "criteria">) {
  if (a.sum !== b.sum) return b.sum - a.sum;
  for (const [index, mark] of a.criteria.entries()) {
    if (mark !== b.criteria[index]) return b.criteria[index] - mark;
  }
  return 0;
}

export function criterionUnits(marks: Prisma.JsonValue) {
  if (!marks || typeof marks !== "object" || Array.isArray(marks)) return;
  const weighted = marks.scale === scale || marks.scale === revisedScale;
  const criteria = weighted ? marks.criteria : marks;
  if (!criteria || typeof criteria !== "object" || Array.isArray(criteria)) return;
  const values = [];
  for (const { key, weight } of marks.scale === revisedScale ? revisedRubric : rubric) {
    const value = criteria[key];
    if (typeof value !== "number" || !Number.isInteger(value) || value < 0 || value > (weighted ? 100 : weight)) return;
    // Express both historical and raw marks in units of 1/(100 * weight) on the ten-point scale.
    values.push(weighted ? value * 10 * weight : value * 1000);
  }
  return values;
}

export function rankFinalized(entries: ScoreInput[], required: number, manualTies = false): Ranked[] {
  const compare = manualTies ? (a: { sum: number }, b: { sum: number }) => b.sum - a.sum : compareFinalized;
  const participants = new Map<string, { sum: number; criteria: number[]; entryIds: string[] }>();
  if (!required) return [];
  for (const { participantId, entryId, ...score } of entries) {
    const previous = participants.get(participantId);
    const order = previous ? compare(score, previous) : -1;
    if (order < 0) participants.set(participantId, { ...score, entryIds: [entryId] });
    else if (order === 0 && previous && !previous.entryIds.includes(entryId)) previous.entryIds.push(entryId);
  }
  const sorted = [...participants].sort(([a, x], [b, y]) => compare(x, y) || a.localeCompare(b));
  let rank = 0;
  return sorted.map(([participantId, score], index) => {
    if (index === 0 || compare(sorted[index - 1][1], score)) rank = index + 1;
    return { participantId, ...score, average: score.sum / (required * 1000), rank };
  });
}

class EventConflict extends Error {
  constructor(readonly status: number, readonly code: string) { super(code); }
}

async function standings(db: ResultDb, week: number, lock: boolean, now: number, manualTies: boolean, amendments: boolean) {
  const round = await db.round.findFirst({ where: { number: week }, select: { id: true, closesAt: true, status: true } });
  if (!round) throw new EventConflict(404, "ROUND_NOT_FOUND");
  if (lock) await db.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`rio-judging-week:${round.id}`}, 0))::text`;
  const roster = await db.judgingAssignment.findMany({ where: { roundId: round.id }, select: { judgeId: true } });
  const entries = await db.submission.findMany({
    where: { roundId: round.id },
    select: { slot: true, status: true, participant: { select: { publicId: true } }, judgeScores: {
      where: { judgeId: { in: roster.map(({ judgeId }) => judgeId) }, finalizedAt: { not: null } }, select: { id: true, total: true, marks: true },
    } },
  });
  const finalized: ScoreInput[] = [];
  const corrected = amendments ? await approvedScores(db, round.id) : undefined;
  let incomplete = 0;
  for (const entry of entries) {
    const entryId = shortSubmissionId(entry.participant.publicId, week, entry.slot);
    const scores = entry.judgeScores.map((score) => corrected?.get(score.id) ?? score);
    const marks = scores.map(({ marks }) => criterionUnits(marks));
    if (!entryId || entry.status !== "SUBMITTED" || !roster.length || marks.length !== roster.length || marks.some((mark) => !mark)) {
      incomplete++;
      continue;
    }
    finalized.push({ participantId: entry.participant.publicId, entryId,
      sum: scores.reduce((sum, { total }) => sum + total.mul(100).toNumber(), 0),
      criteria: rubric.map((_, index) => marks.reduce((sum, record) => sum + (record?.[index] ?? 0), 0)) });
  }
  return { roundId: round.id, rows: rankFinalized(finalized, roster.length, manualTies), incomplete,
    closed: (round.status === "CLOSED" || manualTies) && round.closesAt.getTime() <= now };
}

export function checkedSelection(entryIds: unknown, rows: Ranked[], count: number, resolution: string, allowAlternatives = false) {
  if (!Array.isArray(entryIds) || entryIds.length !== count ||
      entryIds.some((id) => typeof id !== "string") || new Set(entryIds).size !== count || rows.length < count) {
    throw new EventConflict(422, "INVALID_SELECTION");
  }
  const picks = entryIds.map((id: string, index) => {
    const candidate = rows.find(({ entryIds: options }) => options.includes(id));
    if (!candidate || !allowAlternatives && candidate.rank !== rows[index].rank) throw new EventConflict(422, "INVALID_SELECTION");
    return { submissionId: id, participantId: candidate.participantId, rank: candidate.rank, multiple: candidate.entryIds.length > 1 };
  });
  if (new Set(picks.map(({ participantId }) => participantId)).size !== count) throw new EventConflict(422, "DUPLICATE_PARTICIPANT");
  if (picks.some(({ rank, multiple }) => multiple || rows.filter((row) => row.rank === rank).length > 1) && !resolution.trim()) {
    throw new EventConflict(422, "TIE_REQUIRES_REVIEW");
  }
  return picks.map(({ participantId, submissionId }) => ({ participantId, submissionId }));
}

export function prizeSlots(limit: number | null, eligible: number, flexible: boolean) {
  return limit === null ? null : flexible ? Math.min(limit, eligible) : limit;
}

export function eventAdminRoutes(db: PrismaClient, reader: PrismaClient, policy = eventPolicy(), now = Date.now, demoDeadline?: number, amendments = false,
  readDemoDeadline?: () => Promise<number>) {
  const router = Router();
  const demo = demoDeadline !== undefined;
  const demoActive = async () => demoDeadline === undefined || now() < (readDemoDeadline ? await readDemoDeadline() : demoDeadline);
  const prizeCount = (eligible: number) => prizeSlots(policy.count, eligible, demo);
  router.use("/results", (_request, response, next) => {
    if ((response.locals.staff as StaffIdentity).role !== "ADMIN") return response.sendStatus(403);
    next();
  });
  async function pastWinners(tx: ResultDb, roundId: string) {
    if (policy.repeatWinners !== "disallow") return new Set<string>();
    const otherWeeks = amendments ? await tx.$queryRaw<{ winners: Prisma.JsonValue }[]>`SELECT winners FROM public.published_weekly_results WHERE round_id<>${roundId}::uuid`
      : await tx.weeklyPublication.findMany({ where: { state: "PUBLISHED", roundId: { not: roundId } }, select: { winners: true } });
    return new Set(otherWeeks.flatMap(({ winners }) => (winners as Selection[]).map(({ participantId }) => participantId)));
  }
  router.get("/results/:week", async (request, response) => {
    if (!/^[1-3]$/.test(request.params.week)) throw new EventConflict(404, "ROUND_NOT_FOUND");
    const { rows, status, publication, excluded } = await db.$transaction(async (tx) => {
      const { rows, roundId, ...status } = await standings(tx, Number(request.params.week), false, now(), demo, amendments);
      const revised = amendments ? await latestAmendment(tx, roundId) : undefined;
      const publication = revised ?? await tx.weeklyPublication.findUnique({ where: { roundId },
        select: { state: true, version: true, winners: true, resolution: true } });
      const amending = Boolean(revised && revised.state !== "PUBLISHED");
      const publishedSnapshot = amending ? (await publishedResults(tx)).find((result) => result.roundId === roundId)?.winners : undefined;
      return { rows, status: { ...status, amending, publishedSnapshot }, publication,
        excluded: await pastWinners(tx, roundId) };
    }, { isolationLevel: "RepeatableRead" });
    const limit = 40;
    const page = Number(request.query.page ?? 1);
    if (!Number.isSafeInteger(page) || page < 1 || page > 1000) throw new EventConflict(422, "INVALID_PAGE");
    const selection = request.query.selection === "1";
    const eligible = selection ? rows.filter(({ participantId }) => !excluded.has(participantId)) : rows;
    const count = prizeCount(rows.filter(({ participantId }) => !excluded.has(participantId)).length);
    const cutoff = eligible[(count ?? 0) - 1]?.rank;
    const visible = selection ? eligible.filter(({ rank }) => cutoff === undefined || rank <= cutoff) : rows.slice((page - 1) * limit, page * limit);
    const rankCounts = new Map<number, number>();
    for (const { rank } of eligible) rankCounts.set(rank, (rankCounts.get(rank) ?? 0) + 1);
    const people = await reader.participant.findMany({ where: { publicId: { in: visible.map(({ participantId }) => participantId) } },
      select: { publicId: true, name: true } });
    const names = new Map(people.map(({ publicId, name }) => [publicId, name]));
    const active = await demoActive();
    response.json({ ...status, publication, total: rows.length, page, limit, winnerCount: count, rulesReady: policy.repeatWinners !== null,
      canPublish: policy.publish && active, certificatesEnabled: policy.certificates === "winners" && active,
      rows: visible.map(({ sum: _sum, criteria: _criteria, ...entry }) => ({
      ...entry, eligible: !excluded.has(entry.participantId), name: names.get(entry.participantId),
      tied: entry.entryIds.length > 1 || (rankCounts.get(entry.rank) ?? 0) > 1,
    })) });
  });
  router.get("/results/:week/certificate/:place", async (request, response) => {
    if (!/^[1-3]$/.test(request.params.week) || !/^(?:[1-9]|1[0-9]|20)$/.test(request.params.place) ||
        policy.certificates !== "winners" || !await demoActive()) {
      throw new EventConflict(404, "CERTIFICATE_UNAVAILABLE");
    }
    const week = Number(request.params.week);
    const place = Number(request.params.place);
    const winner = (await publishedResults(reader)).find((result) => result.week === week)?.winners[place - 1];
    if (!winner) throw new EventConflict(404, "CERTIFICATE_UNAVAILABLE");
    const person = await reader.participant.findUnique({ where: { publicId: winner.participantId }, select: { name: true } });
    if (!person) throw new EventConflict(404, "CERTIFICATE_UNAVAILABLE");
    const { certificateId, bytes } = await winnerCertificate(person.name, winner.participantId, week, place, demo);
    response.type("application/pdf").attachment(`${certificateId}.pdf`).send(Buffer.from(bytes));
  });
  router.post("/results/:week", json({ limit: "8kb", inflate: false }), async (request, response) => {
    if (!await demoActive()) throw new EventConflict(403, "DEMO_ENDED");
    if (!/^[1-3]$/.test(request.params.week)) throw new EventConflict(404, "ROUND_NOT_FOUND");
    const { action, version, entryIds, resolution } = request.body ?? {};
    const actor = (response.locals.staff as StaffIdentity).email;
    if (!Number.isSafeInteger(version) || version < 0 || !["save", "approve", "publish"].includes(action)) {
      throw new EventConflict(422, "INVALID_ACTION");
    }
    const result = await db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended('rio-weekly-publications', 0))::text`;
      const { roundId, rows, incomplete, closed } = await standings(tx, Number(request.params.week), true, now(), demo, amendments);
      const revised = amendments ? await latestAmendment(tx, roundId) : undefined;
      const current = revised ?? await tx.weeklyPublication.findUnique({ where: { roundId } });
      if (action === "publish" && current?.state === "PUBLISHED" && version === current.version - 1) {
        return { state: current.state, version: current.version };
      }
      if ((current?.version ?? 0) !== version || current?.state === "PUBLISHED") throw new EventConflict(409, "RESULT_CHANGED");
      if (!policy.repeatWinners || !closed || incomplete || !rows.length) throw new EventConflict(409, "RESULT_NOT_READY");
      const excluded = await pastWinners(tx, roundId);
      const eligible = rows.filter(({ participantId }) => !excluded.has(participantId));
      const count = prizeCount(eligible.length);
      if (!count) throw new EventConflict(409, "RESULT_NOT_READY");
      if (action === "save") {
        if (typeof resolution !== "string" || resolution.length > 1000 || resolution.includes("\0")) throw new EventConflict(422, "INVALID_REVIEW");
        const winners = checkedSelection(entryIds, eligible, count, resolution);
        const data = { state: "DRAFT", version: version + 1, winners, resolution: resolution.trim(), approvedBy: null };
        if (revised) {
          await writeAmendment(tx, roundId, data);
          return { state: data.state, version: data.version };
        }
        return tx.weeklyPublication.upsert({ where: { roundId }, create: { roundId, ...data }, update: data, select: { state: true, version: true } });
      }
      if (!current || current.state !== (action === "approve" ? "DRAFT" : "APPROVED")) throw new EventConflict(409, "INVALID_RESULT_STATE");
      checkedSelection((current.winners as Selection[]).map(({ submissionId }) => submissionId), eligible, count, current.resolution);
      if (action === "publish" && (!policy.publish || !await demoActive())) throw new EventConflict(403, "PUBLICATION_DISABLED");
      if (revised) {
        const state = action === "approve" ? "APPROVED" : "PUBLISHED";
        await writeAmendment(tx, roundId, { ...revised, state, version: version + 1,
          approvedBy: action === "approve" ? actor : revised.approvedBy }, action === "publish" ? new Date(now()) : undefined);
        return { state, version: version + 1 };
      }
      return tx.weeklyPublication.update({ where: { roundId }, data: action === "approve"
        ? { state: "APPROVED", approvedBy: actor, version: version + 1 }
        : { state: "PUBLISHED", publishedAt: new Date(now()), version: version + 1 }, select: { state: true, version: true } });
    });
    response.json(result);
  });
  router.use(((error, _request, response, next) => {
    if (error instanceof EventConflict) return response.status(error.status).json({ code: error.code });
    next(error);
  }) satisfies import("express").ErrorRequestHandler);
  return router;
}

export function publishedResults(db: ResultDb) {
  return db.$queryRaw<Published[]>`SELECT week,round_id AS "roundId",winners FROM public.published_weekly_results WHERE week BETWEEN 1 AND 3 ORDER BY week`;
}
