import { timingSafeEqual } from "node:crypto";
import express, { type RequestHandler, type Router } from "express";
import { PrismaPg } from "@prisma/adapter-pg";
import { featureEnabled, isolatedDemoDeadline, officialCompetitionProfile, readRdsFile, readRdsSecret, sydneyRdsDatabase } from "./backend-config.js";
import { resolveRdsSshTunnelConfig, startRdsSshTunnel, type ActiveRdsSshTunnel } from "./rds-ssh-tunnel.js";
import { Prisma, PrismaClient } from "./generated/prisma/client.js";
import { normalizePrivateDemoMobile, registrationRouter, type Participants } from "./registration.js";
import { resolvePhotoLimitBytes, standardPhotoBytes } from "./photo-upload-limits.js";
import { privatePhotoRoutes, privatePhotoUuid } from "./private-photo-routes.js";
import { createPrivatePhotoStorage, resolveDemoPhotoTarget } from "./private-photo-storage.js";
import { createPrivatePhotoSubmissions, PrivatePhotoError, type DemoParticipant } from "./private-photo-submissions.js";
import { participantResults } from "./participant-results.js";
import { privateReturningCodes } from "./returning-code-recovery.js";
import { demoAccessDeadline } from "./demo-schedule.js";
import { hasManagedCompetition, openCompetitionEntry } from "./competition-entry.js";

const defaultPort = 4001;
const defaultHost = "127.0.0.1";
const operatorOrigin = process.env.RIO_REGISTRATION_ORIGIN?.trim() || "http://127.0.0.1:4401";
const fictionalNumber = /^\+120255501\d{2}$/;
const utcTimestamp = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/;

function approvedSyntheticParticipant(fixtures: ReadonlySet<string>, details: DemoParticipant) {
  return fixtures.has(details.whatsapp) && details.name === "RIO Synthetic Participant" &&
    (details.relationName === "" || details.relationName === "RIO Synthetic Relation") && details.age === 30 &&
    details.locality === "RIO Test Locality" && details.address === "RIO Test Address" &&
    (details.email === null || details.email === "" || details.email === "rio-test@example.com");
}

function approvedFlexibleDemoParticipant(details: DemoParticipant, indianMobiles: boolean) {
  return normalizePrivateDemoMobile(details.whatsapp, indianMobiles) !== null &&
    details.name.trim().length > 0 &&
    Number.isInteger(details.age) && details.age >= 18 && details.age <= 60 &&
    details.locality.trim().length > 0 &&
    details.address.trim().length > 0;
}

function allowDemoParticipant(fixtures: ReadonlySet<string>, flexibleSynthetic: boolean, indianMobiles: boolean, details: DemoParticipant) {
  return flexibleSynthetic
    ? approvedFlexibleDemoParticipant(details, indianMobiles)
    : approvedSyntheticParticipant(fixtures, details);
}

export function resolvePrivateRegistrationConfiguration(environment: NodeJS.ProcessEnv = process.env) {
  const host = environment.HOST === "0.0.0.0" ? "0.0.0.0" : defaultHost;
  const port = host === "0.0.0.0" ? Number(environment.PORT ?? defaultPort) : defaultPort;
  if (environment.ENABLE_PRIVATE_RDS_REGISTRATION !== "true" || environment.RIO_DATABASE_MODE !== "rds" ||
      !Number.isInteger(port) || port < 1 || port > 65535 ||
      (host === defaultHost && environment.PORT !== undefined && environment.PORT !== String(defaultPort)) ||
      (environment.ENABLE_LOCAL_REGISTRATION && environment.ENABLE_LOCAL_REGISTRATION !== "false") ||
      environment.RIO_RDS_RUNTIME_PASSWORD_FILE) {
    throw new Error("Invalid private registration configuration");
  }
  for (const flag of [environment.RIO_PRIVATE_DEMO_DYNAMIC_ROUNDS, environment.RIO_PRIVATE_DEMO_MANUAL_LIFECYCLE,
    environment.RIO_PRIVATE_DEMO_INDIAN_MOBILES]) {
    if (flag !== undefined && flag !== "false" && flag !== "true") throw new Error("Invalid private members demo opt-in");
  }
  const dynamicRounds = environment.RIO_PRIVATE_DEMO_DYNAMIC_ROUNDS === "true";
  const demoRoundIds = environment.RIO_PRIVATE_DEMO_ROUND_IDS?.split(",") ?? [];
  if (dynamicRounds && environment.RIO_RDS_STAGE!=="official" && ((environment.RIO_CLIENT_WORKFLOW === "true" ? demoRoundIds.length < 1 || demoRoundIds.length > 9999 : demoRoundIds.length !== 3)
      || new Set(demoRoundIds).size !== demoRoundIds.length ||
      !demoRoundIds.every((id) => privatePhotoUuid.test(id)))) throw new Error("Invalid private round allowlist");
  const manualLifecycle = environment.RIO_PRIVATE_DEMO_MANUAL_LIFECYCLE === "true";
  const indianMobiles = environment.RIO_PRIVATE_DEMO_INDIAN_MOBILES === "true";
  if (indianMobiles && !manualLifecycle) throw new Error("Indian mobiles require the isolated manual members demo");
  const official = officialCompetitionProfile(environment);
  const deadline = environment.RIO_PRIVATE_REGISTRATION_EXPIRES_AT;
  const demoDeadline = isolatedDemoDeadline(environment);
  const expiresAt = manualLifecycle ? demoDeadline ?? Infinity : deadline && utcTimestamp.test(deadline) ? Date.parse(deadline) : NaN;
  if ((manualLifecycle && (deadline || !dynamicRounds)) || (!manualLifecycle &&
      (!Number.isFinite(expiresAt) || expiresAt <= Date.now() ||
       new Date(expiresAt).toISOString().replace(".000Z", "Z") !== deadline))) {
    throw new Error("Invalid private registration deadline");
  }
  const uploadMode = environment.ENABLE_PRIVATE_S3_UPLOADS;
  if (uploadMode !== undefined && uploadMode !== "false" && uploadMode !== "true") {
    throw new Error("Invalid private photo upload opt-in");
  }
  let uploads: { roundId?: string; bucketOwner: string; storage: ReturnType<typeof resolveDemoPhotoTarget> } | undefined;
  if (uploadMode === "true") {
    const roundId = environment.RIO_PRIVATE_PHOTO_ROUND_ID;
    const bucketOwner = environment.RIO_PRIVATE_PHOTO_BUCKET_OWNER;
    if ((dynamicRounds ? Boolean(roundId) : !roundId || !privatePhotoUuid.test(roundId)) ||
        !bucketOwner || !/^\d{12}$/.test(bucketOwner) ||
        environment.RIO_PRIVATE_RDS_PASSWORD_FILE) throw new Error("Invalid private photo upload configuration");
    uploads = { roundId, bucketOwner, storage: resolveDemoPhotoTarget(environment) };
  }
  const flexibleFlag = environment.RIO_PRIVATE_DEMO_FLEXIBLE_SYNTHETIC;
  if (flexibleFlag !== undefined && flexibleFlag !== "false" && flexibleFlag !== "true") {
    throw new Error("Invalid flexible demo configuration");
  }
  const flexibleSynthetic = flexibleFlag === "true";
  if (flexibleSynthetic && !uploads) {
    throw new Error("Flexible demo mode requires private photo uploads");
  }
  if (dynamicRounds && (!uploads || !official && !flexibleSynthetic)) throw new Error("Dynamic rounds require the fictional photo workflow");
  const demo = environment.RIO_RDS_STAGE === "client-demo";
  if (demo && (!uploads || !manualLifecycle || !indianMobiles)) throw new Error("Invalid hosted members demo profile");
  if (official && (!uploads || !manualLifecycle || !indianMobiles || flexibleSynthetic || demoRoundIds.length ||
      environment.RIO_PRIVATE_REGISTRATION_FIXTURES_FILE || environment.RIO_CLIENT_WORKFLOW!=="true" ||
      environment.RIO_WEEKLY_SCORING!=="true" || environment.RIO_REUSABLE_COMPETITION_ENABLED!=="true")) {
    throw new Error("Invalid official photo workflow");
  }
  const database = sydneyRdsDatabase(environment, official ? "rio_official_photo_writer" : demo ? "rio_demo_photo_writer" : uploads ? "rio_private_photo_test" : "rio_private_registration_test");

  const token = readRdsSecret(environment.RIO_PRIVATE_REGISTRATION_TOKEN_FILE, environment.RIO_PRIVATE_REGISTRATION_TOKEN).replace(/\r?\n$/, "");
  if (!/^[A-Za-z0-9_-]{43}$/.test(token) || Buffer.from(token, "base64url").toString("base64url") !== token) {
    throw new Error("Invalid private registration credential");
  }
  const fixturesPath = environment.RIO_PRIVATE_REGISTRATION_FIXTURES_FILE;
  let fixtures = new Set<string>();
  if (!official && (!flexibleSynthetic || fixturesPath?.trim())) {
    const numbers = readRdsFile(fixturesPath)
      .replace(/\r?\n$/, "").split(/\r?\n/);
    fixtures = new Set(numbers);
    if (fixtures.size !== numbers.length || numbers.some((number) => !fictionalNumber.test(number))) {
      throw new Error("Invalid private registration fixtures");
    }
  }
  const maxPhotoBytes = resolvePhotoLimitBytes(environment, standardPhotoBytes);
  return { host, port, database, token, fixtures, expiresAt, demoDeadline, uploads, flexibleSynthetic, dynamicRounds, demoRoundIds, indianMobiles, official, maxPhotoBytes };
}

// Opening a connection through the SSH tunnel often takes over a second, so two seconds turned normal
// variation into 503s. Prisma's own two-second wait for a transaction needs the same allowance.
export const registrationConnectMs = 3000;

// pg-pool closes idle connections after 10 s by default. Checks arrive about every 15 s, so each one reconnected.
const registrationIdleMs = 300_000;

export function registrationDatabase(database: ConstructorParameters<typeof PrismaPg>[0] & object) {
  return new PrismaClient({
    adapter: new PrismaPg({ ...database, options: "-c search_path=public -c timezone=UTC",
      connectionTimeoutMillis: registrationConnectMs, query_timeout: 2000, max: 2,
      idleTimeoutMillis: registrationIdleMs, keepAlive: true }),
    transactionOptions: { maxWait: registrationConnectMs },
  });
}

export function createPrivateRegistrationApp(
  participants: Participants,
  { token, fixtures, expiresAt, demoDeadline, flexibleSynthetic = false, indianMobiles = false, clientWorkflow = false, readDeadline, competitionDb, official = false }: {
    token: string; fixtures: ReadonlySet<string>; expiresAt: number; demoDeadline?: number; flexibleSynthetic?: boolean; indianMobiles?: boolean;
    clientWorkflow?: boolean;
    official?: boolean;
    readDeadline?: () => Promise<number>;
    competitionDb?: PrismaClient;
  },
  now = Date.now,
  uploads?: Router,
  results?: Router,
  recovery?: Router,
  registrationOpen?: () => Promise<unknown>,
) {
  const app = express();
  app.disable("x-powered-by");
  app.disable("etag");
  const expected = Buffer.from(`Bearer ${token}`);
  const requireActiveWindow: RequestHandler = async (_request, response, next) => {
    if (now() >= (readDeadline ? await readDeadline() : expiresAt)) {
      response.set("WWW-Authenticate", "Bearer").status(401).json({ code: "UNAUTHORIZED" });
      return;
    }
    next();
  };

  const authenticate: RequestHandler = (request, response, next) => {
    response.set("Cache-Control", "no-store");
    const presented = Buffer.from(request.get("Authorization") ?? "");
    if (presented.length !== expected.length || !timingSafeEqual(presented, expected)) {
      response.set("WWW-Authenticate", "Bearer").status(401).json({ code: "UNAUTHORIZED" });
      return;
    }
    next();
  };
  app.use("/api/registrations", authenticate, requireActiveWindow, registrationRouter(operatorOrigin, participants, {
    requireActiveWindow: async (request, response, next) => {
      if (clientWorkflow && registrationOpen) {
        try { await registrationOpen(); } catch { response.status(409).json({ code: "ROUND_CLOSED" }); return; }
      }
      await requireActiveWindow(request, response, next);
    }, clientWorkflow, ...(competitionDb ? { scopedRegistration:{ db:competitionDb,now,official,
      deadline:async (db) => demoDeadline!==undefined && !await hasManagedCompetition(db) ? demoAccessDeadline(db,demoDeadline) : expiresAt } } : {}),
    allowFixture: (details) => allowDemoParticipant(fixtures, official || flexibleSynthetic, indianMobiles, details),
  }));
  if (uploads) app.use("/api/private-photo-submissions", authenticate, requireActiveWindow, uploads);
  // Answer explicitly when the feature is off, so the gateway can tell it apart from a missing record or route.
  app.use("/api/private-results", authenticate, requireActiveWindow, results ?? ((_request, response) => {
    response.status(404).json({ code: "PARTICIPANT_UPDATES_DISABLED" });
  }));
  if (recovery) app.use("/api/returning-codes", authenticate, requireActiveWindow, recovery);
  if (competitionDb) app.get("/api/competition-entry", authenticate, requireActiveWindow, async (_request,response) => {
    const current = await openCompetitionEntry(competitionDb,now());
    return response.json(current ? { competitionId:current.competitionId,roundId:current.id,week:current.number,closesAtMs:current.closesAtMs, ...(current.revised ? { revised:true,final:current.final,finalEntryPolicy:current.finalEntryPolicy } : {}) } : null);
  });
  if (official && competitionDb) app.get("/api/official-profile",authenticate,async (_request,response) => {
    await openCompetitionEntry(competitionDb,now());
    response.json({ official:true });
  });
  if (demoDeadline !== undefined) {
    app.get("/api/client-demo", authenticate, ...(readDeadline ? [] : [requireActiveWindow]), async (_request, response) => {
      response.json({ expiresAt: readDeadline ? await readDeadline() : demoDeadline, ...(clientWorkflow ? { clientWorkflow: true } : {}),
        ...(readDeadline ? { dynamicSchedule: true } : {}) });
    });
  }
  return app;
}

export function privateCompetitionRound(
  prisma: PrismaClient, demoRoundIds: string[], serviceFor: (roundId: string) => ReturnType<typeof createPrivatePhotoSubmissions>,
  clock = Date.now,
  scheduled = false,
  clientWorkflow = false,
) {
  return async () => {
    const now = new Date(clock()).toISOString();
    const workflow = clientWorkflow ? Prisma.sql`AND EXISTS (SELECT FROM public.competition_workflow_rounds c
      JOIN public.competition_workflow w ON w.id WHERE c.round_id=rounds.id AND w.starts_at<=${now}::timestamptz AND w.ends_at>${now}::timestamptz)` : Prisma.empty;
    const rounds = await prisma.$queryRaw<{ id: string; number: number; deadline_ms: bigint }[]>`
      SELECT id, number, floor(extract(epoch FROM closes_at)*1000)::bigint AS deadline_ms FROM public.rounds
      WHERE (status = 'OPEN' OR (${scheduled} AND status = 'PLANNED'))
        AND opens_at <= ${now}::timestamptz AND closes_at > ${now}::timestamptz
        ${workflow}
      LIMIT 2
    `;
    if (rounds.length !== 1 || !demoRoundIds.includes(rounds[0].id) || rounds[0].number < 1 || rounds[0].number > 9999) {
      throw new PrivatePhotoError(409, "ROUND_CLOSED");
    }
    const { id, number, deadline_ms } = rounds[0];
    const closesAtMs = Number(deadline_ms);
    if (!Number.isSafeInteger(closesAtMs) || closesAtMs <= clock()) throw new PrivatePhotoError(409, "ROUND_CLOSED");
    return { id, number, closesAtMs, service: serviceFor(id) };
  };
}

async function start() {
  let tunnel: ActiveRdsSshTunnel | undefined;
  let server: ReturnType<ReturnType<typeof createPrivateRegistrationApp>["listen"]> | undefined;
  let closing = false;
  let shutdown = () => {};

  if (process.env.RIO_RDS_SSH_TUNNEL === "true") {
    const tunnelConfig = resolveRdsSshTunnelConfig(process.env);
    tunnel = await startRdsSshTunnel(tunnelConfig, () => {
      if (!closing) {
        process.exitCode = 1;
        setTimeout(() => process.exit(1), 5000).unref();
        shutdown();
      }
    });
  }

  try {
    const config = resolvePrivateRegistrationConfiguration();
  const clientWorkflow = process.env.RIO_CLIENT_WORKFLOW === "true";
  const reusable = process.env.RIO_REUSABLE_COMPETITION_ENABLED === "true";
  if (clientWorkflow && (config.demoDeadline === undefined && !config.official || !config.dynamicRounds || !config.uploads)) {
    throw new Error("Client workflow requires the isolated scheduled demo");
  }
  if (reusable && !clientWorkflow) throw new Error("Reusable competition entry requires the isolated client demo");
  const prisma = registrationDatabase(config.database);
  const fallbackDeadline = config.demoDeadline;
  const readDeadline = clientWorkflow && fallbackDeadline !== undefined
    ? async () => reusable && await hasManagedCompetition(prisma) ? fallbackDeadline : demoAccessDeadline(prisma,fallbackDeadline) : undefined;
  const storage = config.uploads && createPrivatePhotoStorage(config.uploads.bucketOwner, undefined, config.uploads.storage);
  const serviceFor = (roundId: string, competitionId?: string, policy?: { revised: boolean; final: boolean; finalEntryPolicy: "DAILY" | "ONCE" }) => createPrivatePhotoSubmissions({
    prisma,
    storage: storage!,
    roundId,
    scheduled: config.demoDeadline !== undefined || config.official,
    official: config.official,photoPrefix:config.uploads?.storage.prefix,
    comparePhotos: true,
    clientWorkflow,
    demoFallbackDeadline: clientWorkflow && !competitionId ? config.demoDeadline : undefined,
    competitionId,
    ...policy,
    allowParticipant: (details) => allowDemoParticipant(config.fixtures, config.official || config.flexibleSynthetic, config.indianMobiles, details),
  });
  const submissions = config.uploads?.roundId ? serviceFor(config.uploads.roundId) : undefined;
  const demoWeeks = { gte: 1, lte: clientWorkflow ? 9999 : 3 };
  const resolveRound = privateCompetitionRound(prisma, config.demoRoundIds, serviceFor, Date.now, config.demoDeadline !== undefined, clientWorkflow);
  const openRound = config.dynamicRounds ? async () => {
    const round = reusable && (config.official || await hasManagedCompetition(prisma)) ? await openCompetitionEntry(prisma,Date.now()) : await resolveRound();
    if (!round) throw new PrivatePhotoError(409, "ROUND_CLOSED");
    const deadline = readDeadline ? await readDeadline() : config.expiresAt;
    if (Date.now() >= deadline) throw new PrivatePhotoError(409, "ROUND_CLOSED");
    return { ...round, closesAtMs: Math.min(round.closesAtMs, deadline),
      service:"competitionId" in round ? serviceFor(round.id,round.competitionId,round) : round.service };
  } : undefined;
  const routes = config.uploads && privatePhotoRoutes(submissions, {
    token: config.token, roundId: config.uploads.roundId, expiresAt: readDeadline ? Infinity : config.expiresAt, origin: operatorOrigin, now: Date.now, openRound,
    indianMobiles: config.indianMobiles,
    privateMemberLookup: config.official || config.demoDeadline !== undefined,
    profileDb: clientWorkflow ? prisma : undefined,
    maximumFileBytes: config.maxPhotoBytes,
  });
  const results = featureEnabled(process.env, "RIO_EVENT_PARTICIPANT_UPDATES_ENABLED")
    ? participantResults(prisma, config.indianMobiles, undefined, !config.official, clientWorkflow, process.env.RIO_WEEKLY_SCORING === "true",reusable,config.official) : undefined;
  const recovery = (config.official || config.demoDeadline !== undefined && process.env.RIO_DEMO_CORRECTIONS_ENABLED === "true") ? privateReturningCodes(prisma,reusable,config.official) : undefined;
  const app = createPrivateRegistrationApp(prisma.participant, { ...config, clientWorkflow, readDeadline,
    competitionDb:reusable ? prisma : undefined }, Date.now, routes, results, recovery, openRound);
  server = app.listen(config.port, config.host, () => {
    console.log(`RIO private registration listening at http://${config.host}:${config.port}`);
  });
  let sweep: Promise<void> | undefined;
  const cleanup = config.uploads && setInterval(() => {
    if (sweep || (config.demoDeadline === undefined && Date.now() >= config.expiresAt)) return;
    const reconcile = async () => {
      if (submissions) return submissions.reconcileExpired();
      if (reusable) {
        const rounds = await prisma.round.findMany({ where:{ submissions:{ some:{ status:"RESERVED",reservationExpiresAt:{ lte:new Date() } } } },
          select:{ id:true,competitionId:true } });
        let failures = 0;
        for (const round of rounds) failures += await serviceFor(round.id,round.competitionId ?? undefined).reconcileExpired();
        return failures;
      }
      const rounds = await prisma.round.findMany({ where: { id: { in: config.demoRoundIds }, number: demoWeeks }, select: { id: true } });
      let failed = 0;
      for (const round of rounds) failed += await serviceFor(round.id).reconcileExpired();
      return failed;
    };
    sweep = reconcile().then((failures) => {
      if (failures) console.error("Private photo cleanup will retry.");
    }).catch(() => {
      console.error("Private photo cleanup will retry.");
    }).finally(() => { sweep = undefined; });
  }, 15_000);
  cleanup?.unref();
  if (config.uploads) server.requestTimeout = 55_000;
  server.on("error", () => {
    clearInterval(cleanup);
    console.error("RIO private registration could not listen.");
    process.exitCode = 1;
    void Promise.allSettled([
      prisma.$disconnect(),
      tunnel?.close(),
    ]);
  });
  shutdown = () => {
    if (closing) return;
    closing = true;
    clearInterval(cleanup);
    server?.closeIdleConnections?.();
    server?.close(() => {
      void Promise.allSettled([
        Promise.resolve(sweep).then(() => prisma.$disconnect()),
        tunnel?.close(),
      ]).then((results) => {
        if (results[0].status === "rejected") process.exitCode = 1;
      });
    });
  };
  process.once("SIGINT", shutdown);
  process.once("SIGTERM", shutdown);
  } catch (error) {
    await tunnel?.close();
    throw error;
  }
}

if (import.meta.main) {
  try {
    await start();
  } catch (error) {
    const message = error instanceof Error ? error.message : "";

    const safeMessages = new Set([
      "Invalid private registration configuration",
      "Invalid private members demo opt-in",
      "Invalid private round allowlist",
      "Indian mobiles require the isolated manual members demo",
      "Invalid private registration deadline",
      "Invalid private photo upload opt-in",
      "Invalid private photo upload configuration",
      "Invalid flexible demo configuration",
      "Flexible demo mode requires private photo uploads",
      "Dynamic rounds require the fictional photo workflow",
      "Invalid hosted members demo profile",
      "Invalid official photo workflow",
      "Invalid official competition profile",
      "Invalid Sydney RDS role",
      "Invalid Sydney RDS configuration",
      "Invalid RDS CA bundle",
      "Invalid RDS runtime credential",
      "Invalid RDS configuration file",
      "Invalid private registration credential",
      "Invalid private registration fixtures",
      "Client workflow requires the isolated scheduled demo",
      "Reusable competition entry requires the isolated client demo",
      "Invalid photo limit configuration",
      "Invalid RDS SSH tunnel configuration",
      "RDS SSH client unavailable",
      "RDS SSH tunnel exited before becoming ready",
      "Timed out waiting for RDS SSH tunnel port",
    ]);

    console.error(
      safeMessages.has(message)
        ? `RIO registration startup: ${message}`
        : "RIO private registration configuration is invalid."
    );

    process.exitCode = 1;
  }
}
