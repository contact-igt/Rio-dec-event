import { Router, json } from "express";
import type { StaffIdentity } from "./admin-auth.js";
import type { Prisma, PrismaClient } from "./generated/prisma/client.js";
import { shortSubmissionId } from "./submission-reference.js";

export function eventPolicy(environment: NodeJS.ProcessEnv = process.env) {
  const count = environment.RIO_EVENT_WINNER_COUNT;
  if (count !== undefined && !/^(?:[1-9]|1[0-9]|20)$/.test(count)) throw new Error("Invalid winner count");
  const certificates = environment.RIO_EVENT_CERTIFICATES ?? "disabled";
  if (certificates !== "disabled" && certificates !== "winners" && certificates !== "submitted") throw new Error("Invalid certificate policy");
  const repeatWinners = environment.RIO_EVENT_REPEAT_WINNERS ?? null;
  if (repeatWinners !== null && repeatWinners !== "allow" && repeatWinners !== "disallow") throw new Error("Invalid repeat-winner policy");
  return { count: count === undefined ? null : Number(count), certificates, repeatWinners,
    publish: environment.RIO_EVENT_PUBLICATION_ENABLED === "true" };
}

type ResultDb = Prisma.TransactionClient;
type Ranked = { participantId: string; entryIds: string[]; sum: number; average: number; rank: number };
type Selection = { participantId: string; submissionId: string };
type Published = { week: number; roundId: string; winners: Selection[] };
type ScoreInput = { participantId: string; entryId: string; sum: number };

export function rankFinalized(entries: ScoreInput[], required: number): Ranked[] {
  const participants = new Map<string, { sum: number; entryIds: string[] }>();
  if (!required) return [];
  for (const { participantId, entryId, sum } of entries) {
    const previous = participants.get(participantId);
    if (!previous || previous.sum < sum) participants.set(participantId, { sum, entryIds: [entryId] });
    else if (previous.sum === sum && !previous.entryIds.includes(entryId)) previous.entryIds.push(entryId);
  }
  const sorted = [...participants].sort(([a, x], [b, y]) => y.sum - x.sum || a.localeCompare(b));
  let rank = 0;
  return sorted.map(([participantId, { sum, entryIds }], index) => {
    if (index === 0 || sorted[index - 1][1].sum !== sum) rank = index + 1;
    return { participantId, entryIds, sum, average: sum / (required * 1000), rank };
  });
}

class EventConflict extends Error {
  constructor(readonly status: number, readonly code: string) { super(code); }
}

async function standings(db: ResultDb, week: number, lock: boolean, now: number) {
  const round = await db.round.findUnique({ where: { number: week }, select: { id: true, closesAt: true, status: true } });
  if (!round) throw new EventConflict(404, "ROUND_NOT_FOUND");
  if (lock) await db.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`rio-judging-week:${round.id}`}, 0))::text`;
  const roster = await db.judgingAssignment.findMany({ where: { roundId: round.id }, select: { judgeId: true } });
  const entries = await db.submission.findMany({
    where: { roundId: round.id },
    select: { slot: true, status: true, participant: { select: { publicId: true } }, judgeScores: {
      where: { judgeId: { in: roster.map(({ judgeId }) => judgeId) }, finalizedAt: { not: null } }, select: { total: true },
    } },
  });
  const finalized: ScoreInput[] = [];
  let incomplete = 0;
  for (const entry of entries) {
    const entryId = shortSubmissionId(entry.participant.publicId, week, entry.slot);
    if (!entryId || entry.status !== "SUBMITTED" || !roster.length || entry.judgeScores.length !== roster.length) {
      incomplete++;
      continue;
    }
    finalized.push({ participantId: entry.participant.publicId, entryId,
      sum: entry.judgeScores.reduce((sum, { total }) => sum + total.mul(100).toNumber(), 0) });
  }
  return { roundId: round.id, rows: rankFinalized(finalized, roster.length), incomplete,
    closed: round.status !== "PLANNED" && round.closesAt.getTime() <= now };
}

function checkedSelection(entryIds: unknown, rows: Ranked[], count: number, resolution: string) {
  if (!Array.isArray(entryIds) || entryIds.length !== count ||
      entryIds.some((id) => typeof id !== "string") || new Set(entryIds).size !== count || rows.length < count) {
    throw new EventConflict(422, "INVALID_SELECTION");
  }
  const picks = entryIds.map((id: string, index) => {
    const candidate = rows.find(({ entryIds: options }) => options.includes(id));
    if (!candidate || candidate.sum !== rows[index].sum) throw new EventConflict(422, "INVALID_SELECTION");
    return { submissionId: id, participantId: candidate.participantId, sum: candidate.sum, multiple: candidate.entryIds.length > 1 };
  });
  if (new Set(picks.map(({ participantId }) => participantId)).size !== count) throw new EventConflict(422, "DUPLICATE_PARTICIPANT");
  if (picks.some(({ sum, multiple }) => multiple || rows.filter((row) => row.sum === sum).length > 1) && !resolution.trim()) {
    throw new EventConflict(422, "TIE_REQUIRES_REVIEW");
  }
  return picks.map(({ participantId, submissionId }) => ({ participantId, submissionId }));
}

export function eventAdminRoutes(db: PrismaClient, reader: PrismaClient, policy = eventPolicy(), now = Date.now) {
  const router = Router();
  router.use("/results", (_request, response, next) => {
    if ((response.locals.staff as StaffIdentity).role !== "ADMIN") return response.sendStatus(403);
    next();
  });
  async function pastWinners(tx: ResultDb, roundId: string) {
    if (policy.repeatWinners !== "disallow") return new Set<string>();
    const otherWeeks = await tx.weeklyPublication.findMany({ where: { state: "PUBLISHED", roundId: { not: roundId } }, select: { winners: true } });
    return new Set(otherWeeks.flatMap(({ winners }) => (winners as Selection[]).map(({ participantId }) => participantId)));
  }
  router.get("/results/:week", async (request, response) => {
    if (!/^[1-3]$/.test(request.params.week)) throw new EventConflict(404, "ROUND_NOT_FOUND");
    const { rows, status, publication, excluded } = await db.$transaction(async (tx) => {
      const { rows, roundId, ...status } = await standings(tx, Number(request.params.week), false, now());
      const publication = await tx.weeklyPublication.findUnique({ where: { roundId },
        select: { state: true, version: true, winners: true, resolution: true } });
      return { rows, status, publication, excluded: await pastWinners(tx, roundId) };
    }, { isolationLevel: "RepeatableRead" });
    const people = await reader.participant.findMany({ where: { publicId: { in: rows.map(({ participantId }) => participantId) } },
      select: { publicId: true, name: true } });
    const names = new Map(people.map(({ publicId, name }) => [publicId, name]));
    response.json({ ...status, publication, winnerCount: policy.count, rulesReady: policy.repeatWinners !== null, canPublish: policy.publish, rows: rows.map(({ sum, ...entry }) => ({
      ...entry, eligible: !excluded.has(entry.participantId), name: names.get(entry.participantId),
      tied: entry.entryIds.length > 1 || rows.some((row) => row.participantId !== entry.participantId && row.sum === sum),
    })) });
  });
  router.post("/results/:week", json({ limit: "8kb", inflate: false }), async (request, response) => {
    if (!/^[1-3]$/.test(request.params.week)) throw new EventConflict(404, "ROUND_NOT_FOUND");
    const { action, version, entryIds, resolution } = request.body ?? {};
    const actor = (response.locals.staff as StaffIdentity).email;
    if (!Number.isSafeInteger(version) || version < 0 || !["save", "approve", "publish"].includes(action)) {
      throw new EventConflict(422, "INVALID_ACTION");
    }
    const result = await db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended('rio-weekly-publications', 0))::text`;
      const { roundId, rows, incomplete, closed } = await standings(tx, Number(request.params.week), true, now());
      const current = await tx.weeklyPublication.findUnique({ where: { roundId } });
      if (action === "publish" && current?.state === "PUBLISHED" && version === current.version - 1) {
        return { state: current.state, version: current.version };
      }
      if ((current?.version ?? 0) !== version || current?.state === "PUBLISHED") throw new EventConflict(409, "RESULT_CHANGED");
      if (!policy.count || !policy.repeatWinners || !closed || incomplete || !rows.length) throw new EventConflict(409, "RESULT_NOT_READY");
      const excluded = await pastWinners(tx, roundId);
      const eligible = rows.filter(({ participantId }) => !excluded.has(participantId));
      if (action === "save") {
        if (typeof resolution !== "string" || resolution.length > 1000 || resolution.includes("\0")) throw new EventConflict(422, "INVALID_REVIEW");
        const winners = checkedSelection(entryIds, eligible, policy.count, resolution);
        const data = { state: "DRAFT", version: version + 1, winners, resolution: resolution.trim(), approvedBy: null };
        return tx.weeklyPublication.upsert({ where: { roundId }, create: { roundId, ...data }, update: data, select: { state: true, version: true } });
      }
      if (!current || current.state !== (action === "approve" ? "DRAFT" : "APPROVED")) throw new EventConflict(409, "INVALID_RESULT_STATE");
      checkedSelection((current.winners as Selection[]).map(({ submissionId }) => submissionId), eligible, policy.count, current.resolution);
      if (action === "publish" && !policy.publish) throw new EventConflict(403, "PUBLICATION_DISABLED");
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

export function publishedResults(db: PrismaClient) {
  return db.$queryRaw<Published[]>`SELECT week,round_id AS "roundId",winners FROM public.published_weekly_results WHERE week BETWEEN 1 AND 3 ORDER BY week`;
}
