import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { Router, json } from "express";
import { verifyAdminPassword, type AdminAccount, type StaffIdentity } from "./admin-auth.js";
import { Prisma, type PrismaClient } from "./generated/prisma/client.js";
import { isParticipantId } from "./participant-id.js";
import { normalizePrivateDemoMobile } from "./registration.js";
import { issueShortCode, shortCodeHash, shortReturningCode } from "./short-returning-code.js";

const hash = (code: string) => createHash("sha256").update(code).digest();
type RecoveryMatch = {
  id: string; publicId: string; name: string; competitionName: string; active: boolean;
};

async function officialMatches(db: Prisma.TransactionClient, phone: string) {
  return db.$queryRaw<RecoveryMatch[]>`
    SELECT p.id,p.public_id AS "publicId",p.name,c.name AS "competitionName",c.status='ACTIVE' AS active
    FROM public.participants p JOIN public.competitions c ON c.id=p.competition_id AND c.status<>'DRAFT'
    WHERE p.whatsapp=${phone} ORDER BY (c.status='ACTIVE') DESC,c.ends_at DESC,p.id`;
}

function recoveryLock(db: Prisma.TransactionClient, phone: string) {
  return db.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended(${"rio-recovery:"+phone},0))::text`;
}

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

export function privateReturningCodes(db: PrismaClient, reusable = false, official = false, shortCodeKey?: Buffer) {
  const router = Router();
  const shortNumberAttempts = limiter(20, 15 * 60_000, 4096);
  const shortTrafficAttempts = limiter(120, 60_000, 1);
  const allowNumber = limiter(3, 15 * 60_000, 1024);
  const allowTraffic = limiter(45, 60_000, 1);
  router.post("/request", json({ limit: "1kb", inflate: false }), async (request, response) => {
    if (!allowTraffic("all")) return response.sendStatus(429);
    const phone = normalizePrivateDemoMobile(request.body?.whatsapp, true);
    const reference = request.body?.publicId;
    if (phone && (reference === undefined || isParticipantId(reference)) && allowNumber(phone)) {
      await db.$transaction(async (tx) => {
        await recoveryLock(tx,phone);
        if (official) {
          await tx.$executeRaw`WITH match AS (
            SELECT p.id FROM public.participants p JOIN public.competitions c ON c.id=p.competition_id AND c.status<>'DRAFT'
            WHERE p.whatsapp=${phone} AND (${reference ?? null}::text IS NULL OR p.public_id=${reference ?? null}
              OR p.legacy_public_id=${reference ?? null})
            ORDER BY (c.status='ACTIVE') DESC,c.ends_at DESC,p.id LIMIT 1
          ) INSERT INTO public.returning_code_requests (participant_id)
            SELECT id FROM match WHERE NOT EXISTS(SELECT FROM public.returning_code_requests old
              JOIN public.participants previous ON previous.id=old.participant_id WHERE previous.whatsapp=${phone}
              AND (old.resolved_at IS NULL OR old.requested_at>now()-interval '15 minutes'))
            ON CONFLICT (participant_id) WHERE resolved_at IS NULL DO NOTHING`;
          return;
        }
        await tx.$executeRaw`WITH match AS (
          SELECT p.id FROM public.participants p
          ${reusable ? Prisma.sql`LEFT JOIN public.competitions c ON c.id=p.competition_id` : Prisma.empty}
          WHERE p.whatsapp=${phone} AND (${reference ?? null}::text IS NULL OR p.public_id=${reference ?? null}
            OR p.legacy_public_id=${reference ?? null})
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
    if (!phone || typeof code !== "string" || code.length > 84) return response.sendStatus(401);
    if (shortReturningCode.test(code)) {
      if (!official || !shortCodeKey) return response.sendStatus(401);
      if (!shortTrafficAttempts("all") || !shortNumberAttempts(phone)) {
        return response.set("Retry-After", "900").sendStatus(429);
      }
      const [match] = await db.$queryRaw<{ publicId: string }[]>`SELECT p.public_id AS "publicId"
        FROM public.participants p JOIN public.returning_code_replacements c ON c.participant_id=p.id
        WHERE c.code_hash=${shortCodeHash(shortCodeKey,code)} AND p.whatsapp=${phone} AND p.competition_id IS NOT NULL`;
      return match ? response.json({ publicId: match.publicId }) : response.sendStatus(401);
    }
    if (!isParticipantId(publicId)) return response.sendStatus(401);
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

export function recoveryAdmin(db: PrismaClient, reader: PrismaClient, accounts: AdminAccount[], scoped = false, official = false, shortCodeKey?: Buffer) {
  const router = Router();
  const allowReverify = limiter(5, 15 * 60_000, accounts.length);
  router.use("/recovery", (_request, response, next) => {
    if ((response.locals.staff as StaffIdentity).role !== "ADMIN") return response.sendStatus(403);
    next();
  });
  router.get("/recovery", async (_request, response) => {
    const scope = response.locals.competitionId;
    const condition = official && !scope ? Prisma.sql`WHERE p.competition_id IS NOT NULL` :
      scoped ? Prisma.sql`WHERE p.competition_id IS NOT DISTINCT FROM ${scope ?? null}::uuid` : Prisma.empty;
    const rows = await db.$queryRaw<{ publicId:string; whatsapp:string; resolvedAt:Date|null; [key:string]:unknown }[]>`SELECT r.id,p.public_id AS "publicId",r.requested_at AS "requestedAt",
      ${scoped ? Prisma.sql`p.name,p.whatsapp,coalesce(c.name,'Previous competition') AS "competitionName",` : Prisma.empty}
      r.resolved_at AS "resolvedAt",r.resolved_by AS "resolvedBy" FROM public.returning_code_requests r
      JOIN public.participants p ON p.id=r.participant_id
      ${scoped ? Prisma.sql`LEFT JOIN public.competitions c ON c.id=p.competition_id` : Prisma.empty}
      ${condition} ORDER BY (r.resolved_at IS NOT NULL), r.requested_at DESC LIMIT 100`;
    const [count] = await db.$queryRaw<{ pending: number }[]>`SELECT count(*)::int AS pending
      FROM public.returning_code_requests r JOIN public.participants p ON p.id=r.participant_id
      WHERE r.resolved_at IS NULL
        ${condition === Prisma.empty ? Prisma.empty : Prisma.sql`AND ${official && !scope ? Prisma.sql`p.competition_id IS NOT NULL` : Prisma.sql`p.competition_id IS NOT DISTINCT FROM ${scope ?? null}::uuid`}`}`;
    const [overall] = scoped ? await db.$queryRaw<{ pending:number }[]>`SELECT count(*)::int AS pending
      FROM public.returning_code_requests WHERE resolved_at IS NULL` : [count];
    const withMatches = official ? await Promise.all(rows.map(async (row) => {
      if (row.resolvedAt) return row;
      const matches = await officialMatches(db,row.whatsapp);
      if (matches.length < 2 || matches[0].active && matches[0].publicId === row.publicId) return row;
      return { ...row, competitionName:null,
        matches:matches.map(({ publicId, name, competitionName }) => ({ publicId, name, competitionName })) };
    })) : rows;
    response.json({ rows:withMatches,pending:count.pending,overallPending:overall.pending });
  });
  router.post("/recovery/:id", json({ limit: "2kb", inflate: false }), async (request, response) => {
    const actor = (response.locals.staff as StaffIdentity).email;
    const account = accounts.find(({ email }) => email === actor);
    const { password, verification, targetPublicId } = request.body ?? {};
    if (!uuid.test(String(request.params.id)) || typeof verification !== "string" || verification.trim().length < 10 ||
        verification.length > 500 || verification.includes("\0") ||
        (targetPublicId !== undefined && (!official || !isParticipantId(targetPublicId)))) return response.sendStatus(422);
    if (!allowReverify(actor)) return response.sendStatus(429);
    if (!account || !await verifyAdminPassword(account, password)) return response.sendStatus(401);
    const result = await db.$transaction(async (tx) => {
      const scope = response.locals.competitionId;
      const [match] = await tx.$queryRaw<{ participantId: string; publicId: string; phone:string }[]>`SELECT r.participant_id AS "participantId",
        p.public_id AS "publicId",${official ? Prisma.sql`p.whatsapp` : Prisma.sql`''::text`} AS phone
        FROM public.returning_code_requests r JOIN public.participants p ON p.id=r.participant_id
        WHERE r.id=${String(request.params.id)}::uuid AND r.resolved_at IS NULL
          ${official && !scope ? Prisma.sql`AND p.competition_id IS NOT NULL` :
            scoped ? Prisma.sql`AND p.competition_id IS NOT DISTINCT FROM ${scope ?? null}::uuid` : Prisma.empty}
        FOR UPDATE OF r`;
      if (!match) return undefined;
      let target = { id:match.participantId, publicId:match.publicId };
      if (official) {
        await recoveryLock(tx,match.phone);
        const eligible = await officialMatches(tx,match.phone);
        if (eligible.length > 1 && !(eligible[0].active && eligible[0].publicId === match.publicId)) {
          const chosen = eligible.find(({ publicId }) => publicId === targetPublicId);
          if (!chosen) return "IDENTITY_SELECTION_REQUIRED";
          target = chosen;
        } else if (!eligible.some(({ id }) => id === target.id) || targetPublicId && targetPublicId !== target.publicId) {
          return "IDENTITY_SELECTION_REQUIRED";
        }
      }
      const recipient = await reader.participant.findUnique({ where: { publicId: target.publicId }, select: { whatsapp: true } });
      if (!recipient || (official && recipient.whatsapp !== match.phone)) return undefined;
      const code = official && shortCodeKey ? await issueShortCode(tx,shortCodeKey,target.id,true)
        : target.publicId + "." + randomBytes(32).toString("base64url");
      if (!shortReturningCode.test(code)) {
        const digest = hash(code);
        await tx.$executeRaw`INSERT INTO public.returning_code_replacements (participant_id,code_hash) VALUES (${target.id}::uuid,${digest})
          ON CONFLICT (participant_id) DO UPDATE SET code_hash=${digest}`;
      }
      await tx.$executeRaw`UPDATE public.returning_code_requests SET resolved_at=now(),resolved_by=${actor},verification_note=${official ? `Registration ${target.publicId}: ${verification.trim()}` : verification.trim()}
        WHERE id=${String(request.params.id)}::uuid`;
      return { code, whatsapp: recipient.whatsapp };
    });
    if (result === "IDENTITY_SELECTION_REQUIRED") return response.status(409).json({ code:result });
    return result ? response.json(result) : response.sendStatus(409);
  });
  return router;
}
