import { Router, type Request, type Response } from "express";
import type { Prisma, PrismaClient } from "./generated/prisma/client.js";
import type { AdminImageSigner } from "./admin-images.js";
import { isParticipantId } from "./participant-id.js";
import { shortSubmissionId, submissionLookup, withSubmissionId } from "./submission-reference.js";
import { scheduledRound } from "./round-schedule.js";

const completed = { status: "SUBMITTED" } as const;
const roundSelect = { number: true, status: true, opensAt: true, closesAt: true } as const;
const competitionWeeks = { number: { gte: 1, lte: 3 } };
const entrySelect = {
  publicId: true, slot: true, submittedAt: true, status: true,
  participant: { select: { publicId: true, name: true } },
  round: { select: { number: true } },
  images: { select: { kind: true }, take: 2 },
} as const;
const personSelect = {
  publicId: true, name: true, age: true, whatsapp: true, email: true, locality: true, createdAt: true,
  _count: { select: { submissions: { where: completed } } },
} as const;

function parameters(request: Request, withRound = false, judge = false) {
  const { page = "1", limit = "12", q = "", round, sort, review } = request.query;
  if (Object.keys(request.query).some((key) => !["page", "limit", "q", ...(withRound ? ["round", "sort"] : []), ...(judge ? ["review"] : [])].includes(key)) ||
      typeof page !== "string" || !/^[1-9]\d{0,3}$/.test(page) ||
      typeof limit !== "string" || !/^(?:[1-9]|[12]\d|30)$/.test(limit) ||
      typeof q !== "string" || q.length > 100 || /[\u0000-\u001f]/.test(q) ||
      (sort !== undefined && (!withRound || (sort !== "newest" && sort !== "oldest"))) ||
      (round !== undefined && (!withRound || typeof round !== "string" || !/^(?:all|[1-9]\d{0,8})$/.test(round))) ||
      (review !== undefined && (!judge || (review !== "reviewed" && review !== "pending")))) {
    return undefined;
  }
  return { page: Number(page), limit: Number(limit), q: q.trim(), round: round && round !== "all" ? Number(round) : undefined, sort, review };
}

function scope(response: Response) {
  const judge = response.locals.judgeScope as { rounds: string[]; finalized: string[] } | undefined;
  const submissions = { ...completed, ...(judge ? { roundId: { in: judge.rounds } } : {}) };
  const rounds = { ...competitionWeeks, ...(judge ? { id: { in: judge.rounds } } : {}) };
  const person = judge ? { ...personSelect, age: false, whatsapp: false, email: false, locality: false,
    _count: { select: { submissions: { where: submissions } } } } as const : personSelect;
  return { judge, submissions, rounds, person };
}

function submissionFilters(access: ReturnType<typeof scope>, { q, round, review }: NonNullable<ReturnType<typeof parameters>>): Prisma.SubmissionWhereInput {
  const reference = q ? submissionLookup(q) : undefined;
  return {
      ...access.submissions, ...(round ? { round: { number: round } } : {}),
      ...(access.judge && review ? { id: review === "reviewed" ? { in: access.judge.finalized } : { notIn: access.judge.finalized } } : {}),
      ...(q ? { OR: [
        ...(reference ? [reference] : []),
        { publicId: { contains: q, mode: "insensitive" } },
        { participant: { name: { contains: q, mode: "insensitive" } } },
        { participant: { publicId: { contains: q, mode: "insensitive" } } },
      ] } : {}),
    };
}

function missing(response: Response) { return response.status(404).json({ code: "NOT_FOUND" }); }
function invalid(response: Response) { return response.status(400).json({ code: "INVALID_QUERY" }); }
function activeWeek(rounds: { number: number; status: string; opensAt: Date; closesAt: Date }[], now = new Date()) {
  const open = rounds.filter(({ status, opensAt, closesAt }) => status === "OPEN" && opensAt <= now && now < closesAt);
  return open.length === 1 ? open[0].number : null;
}

async function readPhotoReview(db: PrismaClient, submissionId: string, allowedRounds?: string[]) {
  const [status] = await db.$queryRaw<{ state: string }[]>`SELECT photo_check_status AS state
    FROM public.submissions WHERE id=${submissionId}::uuid`;
  const matches = await db.$queryRaw<{ participant: string; week: number; slot: number; kind: string; sourceKind: string; exact: boolean;
    similar: boolean; filename: boolean; accessible: boolean }[]>`
    SELECT p.public_id AS participant,r.number AS week,s.slot,other.kind::text,target.kind::text AS "sourceKind",
      m.exact,m.perceptual AS "similar",m.filename,
      (${allowedRounds === undefined} OR s.round_id::text=ANY(${allowedRounds ?? []}::text[])) AS accessible
    FROM public.submission_images target
    JOIN public.photo_matches m ON target.id IN (m.first_image_id,m.second_image_id)
    JOIN public.submission_images other ON other.id=CASE WHEN target.id=m.first_image_id THEN m.second_image_id ELSE m.first_image_id END
    JOIN public.submissions s ON s.id=other.submission_id AND s.status='SUBMITTED'
    JOIN public.rounds r ON r.id=s.round_id
    JOIN public.participants p ON p.id=s.participant_id
    WHERE target.submission_id=${submissionId}::uuid
    ORDER BY m.exact DESC,m.perceptual DESC,r.number DESC,other.id LIMIT 20`;
  return { photoCheckStatus: status?.state ?? "PENDING", photoMatches: matches.flatMap(({ participant, slot, ...match }) => {
    const entry = shortSubmissionId(participant, match.week, slot);
    return entry ? [{ ...match, entry }] : [];
  }) };
}

export function adminReadApi(db: PrismaClient, signImage?: AdminImageSigner, scheduleClock?: () => number, reviewPhotos = false) {
  const router = Router();
  function timing<T extends Prisma.RoundGetPayload<{ select: typeof roundSelect }>>(rounds: T[]) {
    if (!scheduleClock) return rounds;
    const now = scheduleClock();
    return rounds.map((round) => scheduledRound(round, now));
  }
  router.get("/dashboard", async (_request, response) => {
    const { participants, submissions, rounds, recent } = await db.$transaction(async (transaction) => {
      const participants = await transaction.participant.count();
      const submissions = await transaction.submission.count({ where: completed });
      const rounds = await transaction.round.findMany({
        where: competitionWeeks, orderBy: { number: "asc" },
        select: { ...roundSelect, _count: { select: { submissions: { where: completed } } } },
      });
      const recent = await transaction.submission.findMany({ where: completed, orderBy: [{ submittedAt: "desc" }, { id: "desc" }], take: 5, select: entrySelect });
      return { participants, submissions, rounds, recent };
    }, { isolationLevel: "RepeatableRead" });
    const scheduled = timing(rounds);
    const currentRound = activeWeek(scheduled);
    return response.json({ participants, submissions, rounds: scheduled, recent: recent.map(withSubmissionId), currentRound });
  });

  router.get("/participants", async (request, response) => {
    const options = parameters(request);
    if (!options) return invalid(response);
    const { q, page, limit } = options;
    const access = scope(response);
    const phone = q.replace(/[\s()+-]/g, "");
    const where: Prisma.ParticipantWhereInput = {
      ...(access.judge ? { submissions: { some: access.submissions } } : {}),
      ...(q ? { OR: [{ name: { contains: q, mode: "insensitive" } }, { publicId: { contains: q, mode: "insensitive" } },
        ...(!access.judge && /^\d+$/.test(phone) ? [{ whatsapp: { contains: phone } }] : [])] } : {}),
    };
    const { total, rows } = await db.$transaction(async (transaction) => {
      const total = await transaction.participant.count({ where });
      const rows = await transaction.participant.findMany({ where, select: access.person, orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: limit, skip: (page - 1) * limit });
      return { total, rows };
    }, { isolationLevel: "RepeatableRead" });
    return response.json({ total, rows, page, limit });
  });

  router.get("/participants/:id", async (request, response) => {
    const id = request.params.id;
    const options = parameters(request);
    if (!options) return invalid(response);
    if (!isParticipantId(id)) return missing(response);
    const { page, limit } = options;
    const access = scope(response);
    const person = await db.participant.findUnique({
      where: { publicId: id, ...(access.judge ? { submissions: { some: access.submissions } } : {}) },
      select: {
        ...access.person, relationName: !access.judge, address: !access.judge, consentAt: !access.judge,
        submissions: {
          where: access.submissions, orderBy: [{ submittedAt: "desc" }, { id: "desc" }],
          take: limit, skip: (page - 1) * limit, select: entrySelect,
        },
      },
    });
    if (!person) return missing(response);
    const rounds = await db.round.findMany({
      where: access.rounds,
      orderBy: { number: "asc" },
      select: {
        ...roundSelect,
        _count: { select: { submissions: { where: { ...completed, participant: { publicId: id } } } } },
      },
    });
    const currentRound = activeWeek(timing(rounds));
    const weeks = rounds.map(({ number, _count }) => ({
      week: number, completed: _count.submissions,
      remaining: number === currentRound ? Math.max(0, 2 - _count.submissions) : null,
    }));
    return response.json({ ...person, submissions: person.submissions.map(withSubmissionId), weeks, page, limit });
  });

  router.get("/rounds", async (_request, response) => {
    const rows = await db.round.findMany({
      where: scope(response).rounds, orderBy: { number: "asc" },
      select: { ...roundSelect, _count: { select: { submissions: { where: completed } } } },
    });
    const scheduled = timing(rows);
    return response.json({ rows: scheduled, currentRound: activeWeek(scheduled) });
  });

  router.get("/submissions", async (request, response) => {
    const access = scope(response);
    const options = parameters(request, true, Boolean(access.judge));
    if (!options) return invalid(response);
    const { page, limit, sort } = options;
    const direction = sort === "oldest" ? "asc" : "desc";
    const where = submissionFilters(access, options);
    const { total, rows } = await db.$transaction(async (transaction) => {
      const total = await transaction.submission.count({ where });
      const rows = await transaction.submission.findMany({ where, select: { ...entrySelect, id: true }, orderBy: [{ submittedAt: direction }, { id: direction }], take: limit, skip: (page - 1) * limit });
      return { total, rows };
    }, { isolationLevel: "RepeatableRead" });
    const finalized = new Set(access.judge?.finalized);
    return response.json({ total, rows: rows.map(({ id, ...entry }) => ({ ...withSubmissionId(entry),
      ...(access.judge ? { reviewStatus: finalized.has(id) ? "Reviewed" : "Pending" } : {}) })), page, limit });
  });

  router.get("/submissions/:id", async (request, response) => {
    const id = request.params.id;
    const lookup = submissionLookup(id);
    if (!lookup) return missing(response);
    const access = scope(response);
    const entry = await db.submission.findFirst({
      where: { ...lookup, ...access.submissions },
      select: { ...entrySelect, id: true, roundId: true, participant: { select: { ...access.person, relationName: !access.judge, address: !access.judge, consentAt: !access.judge } } },
    });
    if (!entry || !entry.submittedAt) return missing(response);
    const { id: rowId, roundId, ...record } = entry;
    const time = entry.submittedAt;
    const options = parameters(request, true, Boolean(access.judge));
    if (!options) return invalid(response);
    const direction = options.sort === "oldest" ? "asc" : "desc";
    const filters = submissionFilters(access, {
      ...options, round: request.query.round === "all" ? undefined : entry.round.number,
    });
    const neighbor = async (previous: boolean) => {
      const ascending = previous === (direction === "desc");
      const candidate = await db.submission.findFirst({
        where: { AND: [filters, { OR: [
          { submittedAt: ascending ? { gt: time } : { lt: time } },
          { submittedAt: time, id: ascending ? { gt: rowId } : { lt: rowId } },
        ] }] },
        orderBy: [{ submittedAt: ascending ? "asc" : "desc" }, { id: ascending ? "asc" : "desc" }],
        select: { slot: true, participant: { select: { publicId: true } }, round: { select: { number: true } } },
      });
      return candidate ? shortSubmissionId(candidate.participant.publicId, candidate.round.number, candidate.slot) ?? null : null;
    };
    const [previous, next, photoReview] = await Promise.all([neighbor(true), neighbor(false), reviewPhotos
      ? readPhotoReview(db, rowId, access.judge?.rounds)
      : undefined]);
    return response.json({ ...withSubmissionId(record), previous, next, ...photoReview });
  });

  router.get("/submissions/:id/images/:kind", async (request, response) => {
    const { id, kind } = request.params;
    const lookup = submissionLookup(id);
    if (!lookup || (kind !== "MAIN" && kind !== "VERIFICATION")) return missing(response);
    if (!signImage) return response.status(503).json({ code: "IMAGE_STORAGE_UNAVAILABLE" });
    const image = await db.submissionImage.findFirst({
      where: { kind, submission: { ...scope(response).submissions, ...lookup } },
      select: { objectKey: true, kind: true, contentType: true, submission: { select: { id: true, roundId: true } } },
    });
    if (!image) return missing(response);
    return response.redirect(302, await signImage(image, image.submission.roundId, image.submission.id));
  });
  return router;
}
