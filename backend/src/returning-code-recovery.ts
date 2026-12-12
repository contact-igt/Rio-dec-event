import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { Router, json } from "express";
import { verifyAdminPassword, type AdminAccount, type StaffIdentity } from "./admin-auth.js";
import { Prisma, type PrismaClient } from "./generated/prisma/client.js";
import { isParticipantId } from "./participant-id.js";
import { normalizePrivateDemoMobile } from "./registration.js";

const hash = (code: string) => createHash("sha256").update(code).digest();
const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;

function limiter(maximum: number, duration: number, capacity: number) {
  const windows = new Map<string, { count: number; end: number }>();
  return (key: string) => {
    const now = Date.now();
    const existing = windows.get(key);
    if (existing && existing.end > now) return ++existing.count <= maximum;
    if (windows.size >= capacity) {
      for (const [id, window] of windows) if (window.end <= now) windows.delete(id);
      if (windows.size >= capacity) return false;
    }
    windows.set(key, { count: 1, end: now + duration });
    return true;
  };
}

export function privateReturningCodes(db: PrismaClient, reusable = false, official = false) {
  const router = Router();
  const allowNumber = limiter(3, 15 * 60_000, 1024);
  const allowTraffic = limiter(45, 60_000, 1);
  router.post("/request", json({ limit: "1kb", inflate: false }), async (request, response) => {
    if (!allowTraffic("all")) return response.sendStatus(429);
    const phone = normalizePrivateDemoMobile(request.body?.whatsapp, true);
    const reference = request.body?.publicId;
    if (phone && (reference === undefined || isParticipantId(reference)) && allowNumber(phone)) {
      await db.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended(${"rio-recovery:"+phone},0))::text`;
        await tx.$executeRaw`WITH match AS (
          SELECT p.id FROM public.participants p
          ${reusable ? Prisma.sql`LEFT JOIN public.competitions c ON c.id=p.competition_id` : Prisma.empty}
          WHERE p.whatsapp=${phone} AND (${reference ?? null}::text IS NULL OR p.public_id=${reference ?? null}
            OR p.legacy_public_id=${reference ?? null})
          ${official ? Prisma.sql`AND p.competition_id IS NOT NULL` : Prisma.empty}
          ${reusable ? Prisma.sql`AND (p.competition_id IS NULL OR c.status<>'DRAFT')
            ORDER BY (c.status IN ('ACTIVE','PAUSED')) DESC NULLS LAST,c.ends_at DESC NULLS LAST,p.id` : Prisma.sql`ORDER BY p.id`}
          LIMIT 1
        ) INSERT INTO public.returning_code_requests (participant_id)
          SELECT id FROM match WHERE NOT EXISTS(SELECT FROM public.returning_code_requests old
            WHERE old.participant_id=match.id AND old.requested_at>now()-interval '15 minutes')
          ON CONFLICT (participant_id) WHERE resolved_at IS NULL DO NOTHING`;
      });
    }
    return response.sendStatus(202);
  });
  router.post("/verify", json({ limit: "1kb", inflate: false }), async (request, response) => {
    const { publicId, code, legacy, whatsapp } = request.body ?? {};
    const phone = normalizePrivateDemoMobile(whatsapp, true);
    if (!phone || !isParticipantId(publicId) || typeof code !== "string" || code.length > 84) return response.sendStatus(401);
    const [participant] = await db.$queryRaw<{ replacement: Uint8Array | null }[]>`SELECT c.code_hash AS replacement
      FROM public.participants p LEFT JOIN public.returning_code_replacements c ON c.participant_id=p.id
      WHERE p.whatsapp=${phone} AND (p.public_id=${publicId} OR p.legacy_public_id=${publicId})
      ${official ? Prisma.sql`AND p.competition_id IS NOT NULL` : Prisma.empty}`;
    const valid = participant && (participant.replacement
      ? timingSafeEqual(Buffer.from(participant.replacement), hash(code)) : legacy === true);
    return response.sendStatus(valid ? 204 : 401);
  });
  return router;
}

export function recoveryAdmin(db: PrismaClient, reader: PrismaClient, accounts: AdminAccount[], scoped = false) {
  const router = Router();
  const allowReverify = limiter(5, 15 * 60_000, accounts.length);
  router.use("/recovery", (_request, response, next) => {
    if ((response.locals.staff as StaffIdentity).role !== "ADMIN") return response.sendStatus(403);
    next();
  });
  router.get("/recovery", async (_request, response) => {
    const condition = scoped ? Prisma.sql`WHERE p.competition_id IS NOT DISTINCT FROM ${response.locals.competitionId ?? null}::uuid` : Prisma.empty;
    const rows = await db.$queryRaw`SELECT r.id,p.public_id AS "publicId",r.requested_at AS "requestedAt",
      ${scoped ? Prisma.sql`p.name,p.whatsapp,coalesce(c.name,'Previous competition') AS "competitionName",` : Prisma.empty}
      r.resolved_at AS "resolvedAt",r.resolved_by AS "resolvedBy" FROM public.returning_code_requests r
      JOIN public.participants p ON p.id=r.participant_id
      ${scoped ? Prisma.sql`LEFT JOIN public.competitions c ON c.id=p.competition_id` : Prisma.empty}
      ${condition} ORDER BY (r.resolved_at IS NOT NULL), r.requested_at DESC LIMIT 100`;
    const [count] = await db.$queryRaw<{ pending: number }[]>`SELECT count(*)::int AS pending
      FROM public.returning_code_requests r JOIN public.participants p ON p.id=r.participant_id
      WHERE r.resolved_at IS NULL
        ${scoped ? Prisma.sql`AND p.competition_id IS NOT DISTINCT FROM ${response.locals.competitionId ?? null}::uuid` : Prisma.empty}`;
    const [overall] = scoped ? await db.$queryRaw<{ pending:number }[]>`SELECT count(*)::int AS pending
      FROM public.returning_code_requests WHERE resolved_at IS NULL` : [count];
    response.json({ rows,pending:count.pending,overallPending:overall.pending });
  });
  router.post("/recovery/:id", json({ limit: "2kb", inflate: false }), async (request, response) => {
    const actor = (response.locals.staff as StaffIdentity).email;
    const account = accounts.find(({ email }) => email === actor);
    const { password, verification } = request.body ?? {};
    if (!uuid.test(String(request.params.id)) || typeof verification !== "string" || verification.trim().length < 10 ||
        verification.length > 500 || verification.includes("\0")) return response.sendStatus(422);
    if (!allowReverify(actor)) return response.sendStatus(429);
    if (!account || !await verifyAdminPassword(account, password)) return response.sendStatus(401);
    const result = await db.$transaction(async (tx) => {
      const [match] = await tx.$queryRaw<{ participantId: string; publicId: string }[]>`SELECT r.participant_id AS "participantId",
        p.public_id AS "publicId" FROM public.returning_code_requests r JOIN public.participants p ON p.id=r.participant_id
        WHERE r.id=${String(request.params.id)}::uuid AND r.resolved_at IS NULL
          ${scoped ? Prisma.sql`AND p.competition_id IS NOT DISTINCT FROM ${response.locals.competitionId ?? null}::uuid` : Prisma.empty}
        FOR UPDATE OF r`;
      if (!match) return undefined;
      const recipient = await reader.participant.findUnique({ where: { publicId: match.publicId }, select: { whatsapp: true } });
      if (!recipient) return undefined;
      const code = match.publicId + "." + randomBytes(32).toString("base64url");
      const digest = hash(code);
      await tx.$executeRaw`INSERT INTO public.returning_code_replacements (participant_id,code_hash) VALUES (${match.participantId}::uuid,${digest})
        ON CONFLICT (participant_id) DO UPDATE SET code_hash=${digest}`;
      await tx.$executeRaw`UPDATE public.returning_code_requests SET resolved_at=now(),resolved_by=${actor},verification_note=${verification.trim()}
        WHERE id=${String(request.params.id)}::uuid`;
      return { code, whatsapp: recipient.whatsapp };
    });
    return result ? response.json(result) : response.sendStatus(409);
  });
  return router;
}
