import { Router, type Request, type Response } from "express";
import type { Prisma, PrismaClient } from "./generated/prisma/client.js";
import type { AdminImageSigner } from "./admin-images.js";
import { isParticipantId } from "./participant-id.js";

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
const uuid = "[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}";
const entryId = new RegExp(`^RIO-(?:DEMO-)?${uuid}$`, "i");

function parameters(request: Request, withRound = false) {
  const { page = "1", limit = "12", q = "", round, sort } = request.query;
  if (Object.keys(request.query).some((key) => !["page", "limit", "q", ...(withRound ? ["round", "sort"] : [])].includes(key)) ||
      typeof page !== "string" || !/^[1-9]\d{0,3}$/.test(page) ||
      typeof limit !== "string" || !/^(?:[1-9]|[12]\d|30)$/.test(limit) ||
      typeof q !== "string" || q.length > 100 || /[\u0000-\u001f]/.test(q) ||
      (sort !== undefined && (!withRound || (sort !== "newest" && sort !== "oldest"))) ||
      (round !== undefined && (!withRound || typeof round !== "string" || !/^[1-9]\d{0,8}$/.test(round)))) {
    return undefined;
  }
  return { page: Number(page), limit: Number(limit), q: q.trim(), round: round ? Number(round) : undefined, sort };
}

function missing(response: Response) { return response.status(404).json({ code: "NOT_FOUND" }); }
function invalid(response: Response) { return response.status(400).json({ code: "INVALID_QUERY" }); }
function activeWeek(rounds: { number: number; status: string; opensAt: Date; closesAt: Date }[], now = new Date()) {
  const open = rounds.filter(({ status, opensAt, closesAt }) => status === "OPEN" && opensAt <= now && now < closesAt);
  return open.length === 1 ? open[0].number : null;
}

export function adminReadApi(db: PrismaClient, signImage?: AdminImageSigner) {
  const router = Router();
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
    const currentRound = activeWeek(rounds);
    return response.json({ participants, submissions, rounds, recent, currentRound });
  });

  router.get("/participants", async (request, response) => {
    const options = parameters(request);
    if (!options) return invalid(response);
    const { q, page, limit } = options;
    const phone = q.replace(/[\s()+-]/g, "");
    const where: Prisma.ParticipantWhereInput = q ? { OR: [
      { name: { contains: q, mode: "insensitive" } }, { publicId: { contains: q, mode: "insensitive" } },
      ...(/^\d+$/.test(phone) ? [{ whatsapp: { contains: phone } }] : []),
    ] } : {};
    const { total, rows } = await db.$transaction(async (transaction) => {
      const total = await transaction.participant.count({ where });
      const rows = await transaction.participant.findMany({ where, select: personSelect, orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: limit, skip: (page - 1) * limit });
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
    const person = await db.participant.findUnique({
      where: { publicId: id },
      select: {
        ...personSelect, relationName: true, address: true, consentAt: true,
        submissions: {
          where: completed, orderBy: [{ submittedAt: "desc" }, { id: "desc" }],
          take: limit, skip: (page - 1) * limit, select: entrySelect,
        },
      },
    });
    if (!person) return missing(response);
    const rounds = await db.round.findMany({
      where: competitionWeeks,
      orderBy: { number: "asc" },
      select: {
        ...roundSelect,
        _count: { select: { submissions: { where: { ...completed, participant: { publicId: id } } } } },
      },
    });
    const currentRound = activeWeek(rounds);
    const weeks = rounds.map(({ number, _count }) => ({
      week: number, completed: _count.submissions,
      remaining: number === currentRound ? Math.max(0, 2 - _count.submissions) : null,
    }));
    return response.json({ ...person, weeks, page, limit });
  });

  router.get("/rounds", async (_request, response) => {
    const rows = await db.round.findMany({
      where: competitionWeeks, orderBy: { number: "asc" },
      select: { ...roundSelect, _count: { select: { submissions: { where: completed } } } },
    });
    return response.json({ rows, currentRound: activeWeek(rows) });
  });

  router.get("/submissions", async (request, response) => {
    const options = parameters(request, true);
    if (!options) return invalid(response);
    const { page, limit, q, round, sort } = options;
    const direction = sort === "oldest" ? "asc" : "desc";
    const where: Prisma.SubmissionWhereInput = {
      ...completed, ...(round ? { round: { number: round } } : {}),
      ...(q ? { OR: [
        { publicId: { contains: q, mode: "insensitive" } },
        { participant: { name: { contains: q, mode: "insensitive" } } },
        { participant: { publicId: { contains: q, mode: "insensitive" } } },
      ] } : {}),
    };
    const { total, rows } = await db.$transaction(async (transaction) => {
      const total = await transaction.submission.count({ where });
      const rows = await transaction.submission.findMany({ where, select: entrySelect, orderBy: [{ submittedAt: direction }, { id: direction }], take: limit, skip: (page - 1) * limit });
      return { total, rows };
    }, { isolationLevel: "RepeatableRead" });
    return response.json({ total, rows, page, limit });
  });

  router.get("/submissions/:id", async (request, response) => {
    const id = request.params.id;
    if (!entryId.test(id)) return missing(response);
    const entry = await db.submission.findFirst({
      where: { publicId: id, ...completed },
      select: { ...entrySelect, id: true, roundId: true, participant: { select: { ...personSelect, relationName: true, address: true, consentAt: true } } },
    });
    if (!entry || !entry.submittedAt) return missing(response);
    const { id: rowId, roundId, ...record } = entry;
    const time = entry.submittedAt;
    const neighbor = (previous: boolean) => db.submission.findFirst({
      where: { ...completed, roundId, OR: [
        { submittedAt: previous ? { gt: time } : { lt: time } },
        { submittedAt: time, id: previous ? { gt: rowId } : { lt: rowId } },
      ] },
      orderBy: previous ? [{ submittedAt: "asc" }, { id: "asc" }] : [{ submittedAt: "desc" }, { id: "desc" }],
      select: { publicId: true },
    });
    const [previous, next] = await Promise.all([neighbor(true), neighbor(false)]);
    return response.json({ ...record, previous: previous?.publicId ?? null, next: next?.publicId ?? null });
  });

  router.get("/submissions/:id/images/:kind", async (request, response) => {
    const { id, kind } = request.params;
    if (!entryId.test(id) || (kind !== "MAIN" && kind !== "VERIFICATION")) return missing(response);
    if (!signImage) return response.status(503).json({ code: "IMAGE_STORAGE_UNAVAILABLE" });
    const image = await db.submissionImage.findFirst({
      where: { kind, submission: { ...completed, publicId: id } },
      select: { objectKey: true, kind: true, contentType: true, submission: { select: { id: true, roundId: true } } },
    });
    if (!image) return missing(response);
    return response.redirect(302, await signImage(image, image.submission.roundId, image.submission.id));
  });
  return router;
}
