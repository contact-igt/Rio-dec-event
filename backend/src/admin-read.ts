import { Router, type Request, type Response } from "express";
import { Prisma, type PrismaClient } from "./generated/prisma/client.js";
import type { AdminImageSigner } from "./admin-images.js";
import { isParticipantId } from "./participant-id.js";
import { shortSubmissionId, submissionLookup, withSubmissionId } from "./submission-reference.js";
import { scheduledRound } from "./round-schedule.js";
import { revisedScale, scale } from "./judging.js";
import { weeklyReviewRows } from "./weekly-scoring.js";

const completed = { status: "SUBMITTED" } as const;
const roundSelect = { number: true, status: true, opensAt: true, closesAt: true } as const;
const competitionWeeks = { number: { gte: 1, lte: 3 } };
const entrySelect = (exclusiveFinal: boolean) => ({
  publicId: true, slot: true, submittedAt: true, status: true,
  participant: { select: { publicId: true, name: true } },
  round: { select: { number: true, exclusiveFinal } },
  images: { select: { kind: true }, take: 2 },
} as const);
const personSelect = {
  publicId: true, name: true, age: true, whatsapp: true, email: true, locality: true, createdAt: true,
  _count: { select: { submissions: { where: completed } } },
} as const;

function csvValue(value: string | null) {
  const text = value ?? "";
  const escaped = /^[\s\uFEFF]*[=+\-@]|^[\t\r\n]/.test(text) ? "'" + text : text;
  return `"${escaped.replaceAll('"','""')}"`;
}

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

function scope(response: Response, clientWorkflow = false) {
  const judge = response.locals.judgeScope as { rounds: string[]; finalized: string[] } | undefined;
  const competitionId = response.locals.competitionId as string | null | undefined;
  const owned = competitionId !== undefined ? { competitionId } : {};
  const submissions = { ...completed, ...owned, ...(judge ? { roundId: { in: judge.rounds } } : {}) };
  const rounds = { ...owned, ...(clientWorkflow || competitionId !== undefined ? {} : competitionWeeks), ...(judge ? { id: { in: judge.rounds } } : {}) };
  const person = judge ? { ...personSelect, age: false, whatsapp: false, email: false, locality: false,
    _count: { select: { submissions: { where: submissions } } } } as const :
    competitionId !== undefined ? { ...personSelect, _count: { select: { submissions: { where: submissions } } } } : personSelect;
  return { judge, submissions, rounds, person, competitionId, owned };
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

async function readPhotoReview(db: PrismaClient, submissionId: string, allowedRounds?: string[], competitionId?: string | null) {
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
      ${competitionId !== undefined ? Prisma.sql`AND s.competition_id IS NOT DISTINCT FROM ${competitionId}::uuid` : Prisma.empty}
      ${competitionId !== undefined && allowedRounds ? Prisma.sql`AND s.round_id::text=ANY(${allowedRounds}::text[])` : Prisma.empty}
    ORDER BY m.exact DESC,m.perceptual DESC,r.number DESC,other.id LIMIT 20`;
  return { photoCheckStatus: status?.state ?? "PENDING", photoMatches: matches.flatMap(({ participant, slot, ...match }) => {
    const entry = shortSubmissionId(participant, match.week, slot);
    return entry ? [{ ...match, entry }] : [];
  }) };
}

export function adminReadApi(db: PrismaClient, signImage?: AdminImageSigner, scheduleClock?: () => number, reviewPhotos = false,
  clientWorkflow = false, weeklyScoring = false, judging?: PrismaClient) {
  const router = Router();
  function timing<T extends Prisma.RoundGetPayload<{ select: typeof roundSelect }>>(rounds: T[]) {
    if (!scheduleClock) return rounds;
    const now = scheduleClock();
    return rounds.map((round) => scheduledRound(round, now));
  }
  router.get("/dashboard", async (_request, response) => {
    const access = scope(response, clientWorkflow);
    const { participants, submissions, rounds, recent } = await db.$transaction(async (transaction) => {
      const participants = await transaction.participant.count({ where: access.owned });
      const submissions = await transaction.submission.count({ where: access.submissions });
      const rounds = await transaction.round.findMany({
        where: access.competitionId !== undefined ? access.rounds : competitionWeeks, orderBy: { number: "asc" },
        select: { ...roundSelect, exclusiveFinal: Boolean(access.competitionId), _count: { select: { submissions: { where: access.submissions } } } },
      });
      const recent = await transaction.submission.findMany({ where: access.submissions, orderBy: [{ submittedAt: "desc" }, { id: "desc" }], take: 5, select: entrySelect(Boolean(access.competitionId)) });
      return { participants, submissions, rounds, recent };
    }, { isolationLevel: "RepeatableRead" });
    const scheduled = timing(rounds);
    const currentRound = activeWeek(scheduled);
    return response.json({ participants, submissions, rounds: scheduled, recent: recent.map(withSubmissionId), currentRound });
  });

  router.get("/participants", async (request, response) => {
    const options = parameters(request,true);
    if (!options) return invalid(response);
    const { q, page, limit } = options;
    const access = scope(response, clientWorkflow);
    const entries = { ...access.submissions,...(options.round ? { round:{ number:options.round } } : {}) };
    const person = options.round ? { ...access.person,_count:{ select:{ submissions:{ where:entries } } } } : access.person;
    const phone = q.replace(/[\s()+-]/g, "");
    const where: Prisma.ParticipantWhereInput = {
      ...access.owned,
      ...(access.judge || options.round ? { submissions:{ some:entries } } : {}),
      ...(q ? { OR: [{ name: { contains: q, mode: "insensitive" } }, { publicId: { contains: q, mode: "insensitive" } },
        ...(!access.judge && /^\d+$/.test(phone) ? [{ whatsapp: { contains: phone } }] : [])] } : {}),
    };
    const [total, rows] = await Promise.all([
      db.participant.count({ where }),
      db.participant.findMany({ where, select:person, orderBy:[{ createdAt:"desc" },{ id:"desc" }],
        take:limit,skip:(page-1)*limit }),
    ]);
    return response.json({ total, rows, page, limit });
  });

  router.get("/participants/export.csv", async (_request,response) => {
    if (response.locals.staff?.role !== "ADMIN") return response.sendStatus(403);
    const {competitionId} = scope(response,clientWorkflow);
    if (!competitionId) return response.sendStatus(404);
    const rows = await db.participant.findMany({
      where:{competitionId},orderBy:{publicId:"asc"},take:10001,
      select:{publicId:true,name:true,whatsapp:true,email:true,instagramConfirmedAt:true},
    });
    if (rows.length > 10000) return response.status(413).json({code:"EXPORT_TOO_LARGE"});
    const records = rows.map(person => [person.publicId,person.name,person.whatsapp,person.email,
      person.instagramConfirmedAt?.toISOString() ?? null].map(csvValue).join(","));
    const header = "Registration ID,Name,WhatsApp,Email,Self-confirmed at";
    return response.set("Cache-Control","private, no-store").type("text/csv").attachment("rio-participants.csv")
      .send("\uFEFF"+[header,...records].join("\r\n")+"\r\n");
  });

  router.get("/participants/:id", async (request, response) => {
    const id = request.params.id;
    const options = parameters(request);
    if (!options) return invalid(response);
    if (!isParticipantId(id)) return missing(response);
    const { page, limit } = options;
    const access = scope(response, clientWorkflow);
    const person = await db.participant.findUnique({
      where: { publicId: id, ...access.owned, ...(access.judge ? { submissions: { some: access.submissions } } : {}) },
      select: {
        ...access.person, relationName: !access.judge, address: !access.judge, consentAt: !access.judge,
        instagramConfirmedAt: clientWorkflow && !access.judge, photoUsageConsent: clientWorkflow && !access.judge,
        photoUsageRecordedAt: clientWorkflow && !access.judge,
        submissions: {
          where: access.submissions, orderBy: [{ submittedAt: "desc" }, { id: "desc" }],
          take: limit, skip: (page - 1) * limit, select: entrySelect(Boolean(access.competitionId)),
        },
      },
    });
    if (!person) return missing(response);
    const [rounds, totalPhotos] = await Promise.all([
      db.round.findMany({
        where: access.rounds,
        orderBy: { number: "asc" },
        select: {
          ...roundSelect, exclusiveFinal: Boolean(access.competitionId),
          _count: { select: { submissions: { where: { ...access.submissions, participant: { publicId: id } } } } },
        },
      }),
      db.submissionImage.count({
        where: { submission: { ...access.submissions, participant: { publicId: id } } },
      }),
    ]);
    const currentRound = activeWeek(timing(rounds));
    const weeks = rounds.map(({ number, _count }) => ({
      week: number, completed: _count.submissions,
      remaining: number === currentRound ? Math.max(0, 2 - _count.submissions) : null,
    }));
    return response.json({ ...person, totalPhotos, submissions: person.submissions.map(withSubmissionId), weeks, page, limit });
  });

  router.get("/rounds", async (_request, response) => {
    const access = scope(response, clientWorkflow);
    const rows = await db.round.findMany({
      where: access.rounds, orderBy: { number: "asc" },
      select: { ...roundSelect, exclusiveFinal: Boolean(access.competitionId), _count: { select: { submissions: { where: access.submissions } } } },
    });
    const scheduled = timing(rows);
    return response.json({ rows: scheduled, currentRound: activeWeek(scheduled) });
  });

  router.get("/submissions", async (request, response) => {
    const access = scope(response, clientWorkflow);
    const options = parameters(request, true, Boolean(access.judge));
    if (!options) return invalid(response);
    const { page, limit, sort } = options;
    const direction = sort === "oldest" ? "asc" : "desc";
    const where = submissionFilters(access, options);
    const roundScope = { ...access.submissions, ...(options.round ? { round: { number: options.round } } : {}) };
    const needRoundTotal = Boolean(options.review || options.q);
    const [total, rows, reviewedCount, roundTotal] = await Promise.all([
      db.submission.count({ where }),
      db.submission.findMany({ where, select: { ...entrySelect(Boolean(access.competitionId)), id: true, roundId: true }, orderBy: [{ submittedAt: direction }, { id: direction }], take: limit, skip: (page - 1) * limit }),
      access.judge
        ? (access.judge.finalized.length ? db.submission.count({ where: { ...roundScope, id: { in: access.judge.finalized } } }) : Promise.resolve(0))
        : Promise.resolve(undefined),
      access.judge && needRoundTotal ? db.submission.count({ where: roundScope }) : Promise.resolve(undefined),
    ]);
    const finalized = new Set(access.judge?.finalized);
    const shortlist = clientWorkflow && !(weeklyScoring && judging) && rows.length ? await db.$queryRaw<{ id: string; shortlisted: boolean }[]>`
      SELECT submission_id AS id,shortlisted FROM public.shortlist_reviews WHERE submission_id=ANY(${rows.map(({ id }) => id)}::uuid[])` : [];
    const decisions = new Map(shortlist.map(({ id, shortlisted }) => [id, shortlisted]));
    const byRound = new Map<string, string[]>();
    for (const { id, roundId } of rows) {
      const batch = byRound.get(roundId);
      if (batch) batch.push(id);
      else byRound.set(roundId,[id]);
    }
    const scores = weeklyScoring && judging ? new Map((await Promise.all([...byRound]
      .map(async ([id, pageIds]) => {
        const [row] = await judging.$queryRaw<{ revised: boolean; published: boolean }[]>`SELECT c.revised_workflow AS revised,
          coalesce((SELECT v.state='PUBLISHED' FROM public.scored_shortlist_versions v WHERE v.round_id=r.id ORDER BY v.version DESC LIMIT 1),false) AS published
          FROM public.rounds r JOIN public.competitions c ON c.id=r.competition_id WHERE r.id=${id}::uuid`;
        const reviewed = await weeklyReviewRows(judging,id,row?.revised ? revisedScale : scale,pageIds);
        // Entries left without a score at publication are no longer waiting for review.
        return row?.published ? reviewed.map((entry) => entry.status === "Pending Review" ? { ...entry,status:"Unscored" } : entry) : reviewed;
      }))).flat().map((row) => [row.submissionId,row])) : undefined;
    return response.json({ total,
      ...(access.judge && reviewedCount !== undefined
        ? { reviewCounts: { reviewed: reviewedCount, pending: Math.max(0, (roundTotal ?? total) - reviewedCount) } }
        : {}),
      rows: rows.map(({ id, roundId: _roundId, ...entry }) => ({ ...withSubmissionId(entry),
      ...(scores ? (() => {
        const score = scores.get(withSubmissionId(entry).submissionId ?? entry.publicId);
        return { reviewStatus:score?.status ?? "Pending Review",score:score?.value ? score.value.sum/1000 : null };
      })()
        : clientWorkflow ? { reviewStatus: !decisions.has(id) ? "Pending Review" : decisions.get(id) ? "Shortlisted" : "Not Shortlisted" }
        : access.judge ? { reviewStatus: finalized.has(id) ? "Reviewed" : "Pending" } : {}) })), page, limit });
  });

  router.get("/submissions/:id", async (request, response) => {
    const id = request.params.id;
    const lookup = submissionLookup(id);
    if (!lookup) return missing(response);
    const access = scope(response, clientWorkflow);
    const entry = await db.submission.findFirst({
      where: { ...lookup, ...access.submissions },
      select: { ...entrySelect(Boolean(access.competitionId)), id: true, roundId: true, participant: { select: { ...access.person,
        relationName: !access.judge, address: !access.judge, consentAt: !access.judge } } },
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
      ? readPhotoReview(db, rowId, access.judge?.rounds, access.competitionId)
      : undefined]);
    return response.json({ ...withSubmissionId(record), previous, next, ...photoReview });
  });

  router.get("/submissions/:id/images/:kind", async (request, response) => {
    const { id, kind } = request.params;
    const lookup = submissionLookup(id);
    if (!lookup || (kind !== "MAIN" && kind !== "VERIFICATION")) return missing(response);
    if (!signImage) return response.status(503).json({ code: "IMAGE_STORAGE_UNAVAILABLE" });
    const image = await db.submissionImage.findFirst({
      where: { kind, submission: { ...scope(response, clientWorkflow).submissions, ...lookup } },
      select: { objectKey: true, kind: true, contentType: true, submission: { select: { id: true, roundId: true } } },
    });
    if (!image) return missing(response);
    const variant = request.query.variant;
    if (variant === "preview" || variant === "view") {
      const derived = await signImage.preview?.(image, image.submission.roundId, image.submission.id, variant);
      if (!derived) return response.status(503).json({ code: "IMAGE_PREVIEW_UNAVAILABLE" });
      return response.set("Cache-Control", "private, no-store").type("webp").send(derived);
    }
    return response.redirect(302, await signImage(image, image.submission.roundId, image.submission.id));
  });
  return router;
}
