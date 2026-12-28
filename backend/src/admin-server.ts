import { timingSafeEqual } from "node:crypto";
import express, { type ErrorRequestHandler, type RequestHandler } from "express";
import { clientWorkflowRoutes, publicClientResults, publicOwnedCompetition } from "./client-workflow.js";
import { competitionDraftRoutes } from "./competition-drafts.js";
import { competitionHistoryRoutes } from "./competition-history.js";
import { competitionSponsorRoutes } from "./competition-sponsors.js";
import { competitionIdPattern } from "./competition-identity.js";
import { hasManagedCompetition } from "./competition-entry.js";
import { sponsorStorage,type SponsorStorage } from "./sponsor-storage.js";
import { demoAccessDeadline } from "./demo-schedule.js";
import { PrismaPg } from "@prisma/adapter-pg";
import { readAdminAccount, adminAuth, type AdminAccount } from "./admin-auth.js";
import { adminReadApi } from "./admin-read.js";
import { adminLiveImageRole, createAdminImageSigner, type AdminImageSigner } from "./admin-images.js";
import { featureEnabled, isolatedDemoDeadline, officialCompetitionProfile, readRdsFile, readRdsSecret, sydneyRdsDatabase } from "./backend-config.js";
import { resolveRdsSshTunnelConfig, startRdsSshTunnel, type ActiveRdsSshTunnel } from "./rds-ssh-tunnel.js";
import { PrismaClient } from "./generated/prisma/client.js";
import { resolveDemoPhotoTarget } from "./private-photo-storage.js";
import { judgeAuthentication, judgeReadScope, judgingApi } from "./judging.js";
import { eventAdminRoutes, eventPolicy, publishedResults } from "./event-results.js";
import { recoveryAdmin } from "./returning-code-recovery.js";

const databaseRole = "rio_admin_reader";
export const adminReadOnlyOptions = "-c search_path=public -c timezone=UTC -c default_transaction_read_only=on -c statement_timeout=5000";

export function resolveAdminDatabase(environment: NodeJS.ProcessEnv) {
  if (environment.RIO_ADMIN_DB_MODE === "sydney-live") {
    return { ...sydneyRdsDatabase(environment, officialCompetitionProfile(environment) ? "rio_official_admin_reader" : "rio_admin_live_reader"), options: adminReadOnlyOptions };
  }
  if (environment.RIO_ADMIN_DB_MODE === "sydney-development") {
    return { ...sydneyRdsDatabase(environment, databaseRole), options: adminReadOnlyOptions };
  }
  if (environment.RIO_ADMIN_DB_MODE !== "local" ||
      Object.entries(environment).some(([name, value]) => value && /^PG(?:HOST(?:ADDR)?|PORT|USER|DATABASE|OPTIONS|SERVICE(?:FILE)?|REPLICATION|PASSWORD|PASSFILE|SSL.*)$/i.test(name))) {
    throw new Error("Invalid admin database configuration");
  }
  const port = Number(environment.RIO_ADMIN_DB_PORT ?? 5432);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error("Invalid local admin database port");
  const password = readRdsSecret(environment.RIO_ADMIN_DB_PASSWORD_FILE, environment.RIO_ADMIN_DB_PASSWORD).replace(/\r?\n$/, "");
  if (!password.trim() || /[\r\n\0]/.test(password)) throw new Error("Invalid admin database credential");
  return { host: "127.0.0.1", port, database: "rio_kolam", user: databaseRole, password, ssl: false, options: adminReadOnlyOptions } as const;
}

export function resolveAdminWebConfiguration(environment: NodeJS.ProcessEnv) {
  const live = environment.RIO_ADMIN_DB_MODE === "sydney-live";
  const origin = environment.RIO_ADMIN_ORIGIN ?? (live ? "" : "http://127.0.0.1:3001");
  const parsed = new URL(origin);
  const localOrigin = origin === "http://127.0.0.1:3001" || origin === "http://localhost:3001";
  if (parsed.origin !== origin || (parsed.protocol !== "https:" && (live || !localOrigin)) ||
      (live && (parsed.port || !/^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$/.test(parsed.hostname) ||
        parsed.hostname.endsWith(".localhost")))) {
    throw new Error("Invalid admin browser origin");
  }
  if (!live) return { origin };
  const token = readRdsSecret(environment.RIO_ADMIN_PROXY_TOKEN_FILE, environment.RIO_ADMIN_PROXY_TOKEN).replace(/\r?\n$/, "");
  if (!/^[a-f0-9]{64}$/.test(token)) throw new Error("Invalid admin gateway credential");
  const imageRole = adminLiveImageRole(environment.RIO_ADMIN_BUCKET_OWNER ?? "", environment.RIO_ADMIN_S3_ROLE_ARN);
  return { origin, token, imageRole };
}

function requireGateway(token: string): RequestHandler {
  const expected = Buffer.from(`Bearer ${token}`);
  return (request, response, next) => {
    const header = Buffer.from(request.get("Authorization") ?? "");
    if (header.length !== expected.length || !timingSafeEqual(header, expected)) {
      return response.status(401).json({ code: "GATEWAY_AUTH_REQUIRED" });
    }
    return next();
  };
}

export function createAdminApp(options: {
  db: PrismaClient; judging?: PrismaClient; account: AdminAccount; candidate?: AdminAccount; origin: string; now?: () => number; signImage?: AdminImageSigner; gatewayToken?: string;
  resultsPolicy?: ReturnType<typeof eventPolicy>;
  demoDeadline?: number;
  corrections?: boolean;
  reviewSafeguards?: boolean;
  reviewPhotos?: boolean;
  clientWorkflow?: boolean;
  weeklyScoring?: boolean;
  reusable?: boolean;
  official?: boolean;
  officialCompetitionId?: string | null;
  sponsorStore?:SponsorStorage;
}) {
  const app = express();
  app.disable("x-powered-by");
  app.use((_request, response, next) => {
    response.set({ "Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer", "X-Content-Type-Options": "nosniff" });
    next();
  });
  if (options.gatewayToken) app.use("/api/admin", requireGateway(options.gatewayToken));
  if (options.judging) app.get("/api/event/winners", async (request, response) => {
    if (options.official) response.set("X-RIO-Profile","official");
    const managed = options.official || options.reusable && await hasManagedCompetition(options.db);
    const demoDeadline = !managed && options.clientWorkflow && options.demoDeadline !== undefined
      ? await demoAccessDeadline(options.db, options.demoDeadline) : options.demoDeadline;
    const demo = demoDeadline !== undefined;
    if (request.query.logo !== undefined) {
      if (options.officialCompetitionId !== undefined || !options.reusable || !options.official && (!demo || (options.now ?? Date.now)()>=demoDeadline) ||
          typeof request.query.logo !== "string" || !competitionIdPattern.test(request.query.logo)) return response.sendStatus(404);
      const [image] = await options.db.$queryRaw<{ logo:Uint8Array|null; key:string|null }[]>`SELECT s.logo,s.logo_object_key AS key FROM public.competition_sponsors s
        JOIN public.competitions c ON c.id=s.competition_id AND c.status IN ('ACTIVE','PAUSED') AND c.deleted_at IS NULL
        WHERE s.id=${request.query.logo}::uuid AND s.visible`;
      const body = image?.key && options.sponsorStore ? await options.sponsorStore.get(image.key) : image?.logo && Buffer.from(image.logo);
      return body ? response.type("image/webp").send(body) : response.sendStatus(404);
    }
    if (request.query.workflow === "1") {
      if (!options.clientWorkflow || !options.official && (!demo || (options.now ?? Date.now)() >= demoDeadline)) return response.json({ active: false });
      if (options.reusable) {
        const owned = await publicOwnedCompetition(options.db,(options.now ?? Date.now)(),options.official,options.judging,options.officialCompetitionId);
        if (owned) return response.json(owned);
      }
      return response.json(await publicClientResults(options.db,options.weeklyScoring));
    }
    if (options.official) return response.json([]);
    const results = demo && (options.now ?? Date.now)() >= demoDeadline ? [] : await publishedResults(options.db);
    response.json(results.map(({ week, winners }) => ({ week, ...(demo ? { demo: true } : {}),
      winners: winners.map(({ participantId }, index) => ({ participantId, place: index + 1 })) })));
  });
  app.use("/api/admin", adminAuth(options.account, options.origin, options.now, options.judging && judgeAuthentication(options.judging), options.candidate,
    options.clientWorkflow,options.weeklyScoring));
  const recovery = options.corrections && options.judging ? recoveryAdmin(options.judging,options.db,
    options.candidate ? [options.account,options.candidate] : [options.account],options.reusable,options.official) : undefined;
  if (recovery && (!options.reusable || options.official)) app.use("/api/admin",recovery);
  if (options.judging) {
    if (options.clientWorkflow) {
      if (options.reusable) app.use("/api/admin/competitions/:competitionId/sponsors",competitionSponsorRoutes(options.judging,options.sponsorStore));
      app.use("/api/admin/competitions/:competitionId/history",
        competitionHistoryRoutes(options.db, options.judging, options.signImage, options.reviewPhotos ?? options.reviewSafeguards,
          options.reusable ? clientWorkflowRoutes(options.judging,options.now ?? Date.now,options.demoDeadline,options.resultsPolicy,true,true,options.official) : undefined,
          options.reusable ? recovery : undefined,options.official));
      app.use("/api/admin", competitionDraftRoutes(options.judging,options.reusable,options.now,options.official));
      if (options.reusable) {
        const ownedWorkflow = clientWorkflowRoutes(options.judging,options.now ?? Date.now,options.demoDeadline,options.resultsPolicy,true,true,options.official);
        const ownedRead = adminReadApi(options.db,options.signImage,options.now ?? Date.now,options.reviewPhotos,true,true,options.judging);
        const ownedJudgeScope = judgeReadScope(options.judging,true,true,options.db);
        const ownedJudging = judgingApi(options.judging,options.account.email,options.candidate?.email,
          options.corrections,options.reviewSafeguards,true,options.official);
        app.use("/api/admin",async (request,response,next) => {
          if (!/^\/(workflow|judging|dashboard|participants|rounds|submissions|results|recovery)(\/|$)/.test(request.path)) return next();
          const choice = response.locals.staff?.role==="ADMIN" ? request.get("X-RIO-View-Competition") : undefined;
          if (choice && choice!=="legacy" && !competitionIdPattern.test(choice)) return response.status(400).json({ code:"INVALID_COMPETITION" });
          if (choice==="legacy") {
            if (options.official) return response.sendStatus(404);
            if (request.method!=="GET" && !request.path.startsWith("/recovery")) return response.sendStatus(403);
            response.locals.competitionId = null;
            if (request.path.startsWith("/recovery") && recovery) return recovery(request,response,next);
            if (/^\/(dashboard|participants|rounds|submissions)(\/|$)/.test(request.path)) return ownedRead(request,response,next);
            return response.sendStatus(404);
          }
          const [active] = await options.db.$queryRaw<{ id:string;status:string }[]>`
            SELECT id,status FROM public.competitions WHERE status<>'DRAFT' AND deleted_at IS NULL
            AND (${choice ?? null}::text IS NULL OR id::text=${choice ?? null})
            ORDER BY (status IN ('ACTIVE','PAUSED')) DESC,updated_at DESC,id LIMIT 1`;
          if (choice && !active) return response.status(404).json({ code:"COMPETITION_NOT_FOUND" });
          if (!active) {
            if (!options.official && !await hasManagedCompetition(options.db)) return next();
            if (options.official && request.method==="GET") {
              if (request.path==="/dashboard") return response.json({ participants:0,submissions:0,rounds:[],recent:[],currentRound:null });
              if (["/participants","/rounds","/submissions"].includes(request.path)) return response.json({ rows:[],total:0,page:1,limit:12 });
            }
            if (request.path.startsWith("/recovery") && recovery) return recovery(request,response,next);
            return response.status(404).json({ code:"COMPETITION_NOT_FOUND" });
          }
          if (!["ACTIVE","PAUSED"].includes(active.status) && request.method!=="GET" && !request.path.startsWith("/recovery")) return response.sendStatus(403);
          if (request.method === "POST" && /^\/(workflow\/(final|shortlist|instagram)|judging\/weeks)(\/|$)/.test(request.path) &&
              request.body?.competitionId !== active.id && request.get("X-RIO-Competition") !== active.id) {
            return response.status(409).json({ code:"RESULT_CHANGED" });
          }
          response.locals.competitionId = active.id;
          if (request.path.startsWith("/workflow")) return ownedWorkflow(request,response,next);
          if (/^\/(dashboard|participants|rounds|submissions)(\/|$)/.test(request.path)) {
            return ownedJudgeScope(request,response,(error?: unknown) => error ? next(error) : ownedRead(request,response,next));
          }
          if (request.path.startsWith("/judging")) return ownedJudging(request,response,next);
          if (request.path.startsWith("/recovery") && recovery) return recovery(request,response,next);
          return response.status(404).json({ code:"NOT_FOUND" });
        });
        if (recovery) app.use("/api/admin",recovery);
      }
      app.use("/api/admin", clientWorkflowRoutes(options.judging, options.now ?? Date.now, options.demoDeadline, options.resultsPolicy,options.weeklyScoring));
      app.use("/api/admin/results", (request, response, next) => {
        if (request.method === "GET" && /^\/[1-3]\/certificate\/[1-9]\d?$/.test(request.path)) return next();
        return response.sendStatus(404);
      });
      app.use("/api/admin", eventAdminRoutes(options.judging, options.db, options.resultsPolicy, options.now, options.demoDeadline, true,
        () => demoAccessDeadline(options.db, options.demoDeadline!)));
    } else app.use("/api/admin", eventAdminRoutes(options.judging, options.db, options.resultsPolicy, options.now, options.demoDeadline, true));
    app.use("/api/admin", judgingApi(options.judging, options.account.email, options.candidate?.email, options.corrections,
      options.reviewSafeguards, options.clientWorkflow), judgeReadScope(options.judging, options.clientWorkflow,options.weeklyScoring,options.db));
  }
  app.use("/api/admin", adminReadApi(options.db, options.signImage,
    options.demoDeadline !== undefined ? options.now ?? Date.now : undefined, options.reviewPhotos ?? options.reviewSafeguards, options.clientWorkflow,
    options.weeklyScoring,options.judging));
  app.use((_request, response) => response.status(404).json({ code: "NOT_FOUND" }));
  const handleError: ErrorRequestHandler = (error, request, response, _next) => {
    const status = [400, 413, 415].includes(error.status) ? error.status : 503;
    if (status === 503) {
      const errorName = error instanceof Error && /^[A-Za-z0-9_]{1,64}$/.test(error.name) ? error.name : "Error";
      const rawCode = error && typeof error === "object" && "code" in error && typeof error.code === "string" ? error.code : undefined;
      const errorCode = rawCode && /^[A-Za-z0-9_-]{1,32}$/.test(rawCode) ? rawCode : "UNKNOWN";
      const safePath = /^\/[A-Za-z0-9_./-]{0,80}$/.test(request.path) ? request.path : "/unknown";
      console.error(`RIO admin request failed: status=503 path=${safePath} name=${errorName} code=${errorCode}`);
    }
    response.status(status).json({ code: status === 503 ? "ADMIN_UNAVAILABLE" : "INVALID_INPUT" });
  };
  app.use(handleError);
  return app;
}

export type AdminStartupPhase =
  | "SSH_TUNNEL_CONFIG"
  | "SSH_TUNNEL_CONNECT"
  | "WORKFLOW_CONFIG"
  | "WEB_CONFIG"
  | "ACCOUNT_CONFIG"
  | "DATABASE_CONFIG"
  | "AWS_STORAGE"
  | "DATABASE_CONNECT"
  | "HTTP_LISTEN";

export type AdminStartupCategory =
  | "CONFIG_VALIDATION"
  | "SSH_TUNNEL"
  | "TLS_CERTIFICATE"
  | "DATABASE_CONNECTION"
  | "AWS_CONFIGURATION"
  | "UNKNOWN";

export class AdminStartupPhaseError extends Error {
  constructor(
    readonly phase: AdminStartupPhase,
    readonly category: AdminStartupCategory,
  ) {
    super(`Admin startup failed at ${phase}`);
  }
}

const tlsErrorCodes = new Set([
  "DEPTH_ZERO_SELF_SIGNED_CERT",
  "SELF_SIGNED_CERT_IN_CHAIN",
  "UNABLE_TO_VERIFY_LEAF_SIGNATURE",
  "UNABLE_TO_GET_ISSUER_CERT",
  "UNABLE_TO_GET_ISSUER_CERT_LOCALLY",
  "CERT_HAS_EXPIRED",
  "CERT_NOT_YET_VALID",
  "ERR_TLS_CERT_ALTNAME_INVALID",
]);

function readErrorCode(error: unknown): string {
  if (!error || typeof error !== "object") return "";
  const record = error as { code?: unknown; cause?: unknown };
  if (typeof record.code === "string" && record.code) return record.code;
  if (record.cause && typeof record.cause === "object") {
    const causeCode = (record.cause as { code?: unknown }).code;
    if (typeof causeCode === "string") return causeCode;
  }
  return "";
}

/** Classify startup failures strictly by explicit phase and TLS error codes without exposing raw messages. */
export function classifyAdminStartupError(phase: AdminStartupPhase, error: unknown): AdminStartupCategory {
  if (error instanceof Error && error.message === "Invalid RDS CA bundle") {
    return "TLS_CERTIFICATE";
  }
  const code = readErrorCode(error);
  if (tlsErrorCodes.has(code) || code.startsWith("ERR_TLS_") || code.startsWith("ERR_SSL_")) {
    return "TLS_CERTIFICATE";
  }
  switch (phase) {
    case "SSH_TUNNEL_CONFIG":
    case "SSH_TUNNEL_CONNECT":
      return "SSH_TUNNEL";
    case "WORKFLOW_CONFIG":
    case "WEB_CONFIG":
    case "ACCOUNT_CONFIG":
    case "DATABASE_CONFIG":
      return "CONFIG_VALIDATION";
    case "AWS_STORAGE":
      return "AWS_CONFIGURATION";
    case "DATABASE_CONNECT":
      return "DATABASE_CONNECTION";
    case "HTTP_LISTEN":
    default:
      return "UNKNOWN";
  }
}

export async function start(
  environment: NodeJS.ProcessEnv,
  tunnelStarter: typeof startRdsSshTunnel = startRdsSshTunnel,
) {
  let tunnel: ActiveRdsSshTunnel | undefined;
  let db: PrismaClient | undefined;
  let judging: PrismaClient | undefined;
  let server: ReturnType<ReturnType<typeof createAdminApp>["listen"]> | undefined;
  let closing = false;
  let phase: AdminStartupPhase = "WORKFLOW_CONFIG";

  const shutdown = () => {
    if (closing) return;
    closing = true;
    server?.closeIdleConnections?.();
    const finish = () => {
      void Promise.allSettled([
        db?.$disconnect(),
        judging?.$disconnect(),
        tunnel?.close(),
      ]).then((results) => {
        if (results[0].status === "rejected" || results[1].status === "rejected") {
          process.exitCode = 1;
        }
      });
    };
    if (server) {
      server.close(finish);
    } else {
      finish();
    }
  };

  try {
    if (environment.RIO_RDS_SSH_TUNNEL === "true") {
      phase = "SSH_TUNNEL_CONFIG";
      const tunnelConfig = resolveRdsSshTunnelConfig(environment);
      phase = "SSH_TUNNEL_CONNECT";
      tunnel = await tunnelStarter(tunnelConfig, () => {
        if (!closing) {
          process.exitCode = 1;
          setTimeout(() => process.exit(1), 5000).unref();
          shutdown();
        }
      });
    }

    phase = "WORKFLOW_CONFIG";
    const demoDeadline = isolatedDemoDeadline(environment);
    const official = officialCompetitionProfile(environment);
    const clientWorkflow = environment.RIO_CLIENT_WORKFLOW === "true";
    const weeklyScoring = environment.RIO_WEEKLY_SCORING === "true";
    const reusable = environment.RIO_REUSABLE_COMPETITION_ENABLED === "true";
    if (reusable && (!weeklyScoring || !clientWorkflow || demoDeadline === undefined && !official && environment.RIO_ADMIN_DB_MODE !== "local")) {
      throw new Error("Reusable workflows require the isolated scored competition profile");
    }
    if (weeklyScoring && !clientWorkflow) throw new Error("Weekly scoring requires the client workflow");
    if (clientWorkflow && demoDeadline === undefined && !official && environment.RIO_ADMIN_DB_MODE !== "local") throw new Error("Client workflow requires an isolated demo");
    if (official && (!reusable || environment.RIO_ENABLE_JUDGING!=="true") ||
        (official || environment.RIO_RDS_STAGE === "client-demo") && environment.RIO_ADMIN_DB_MODE !== "sydney-live") {
      throw new Error("Hosted demo requires the authenticated read-only admin profile");
    }
    phase = "WEB_CONFIG";
    const { origin, token, imageRole } = resolveAdminWebConfiguration(environment);
    phase = "ACCOUNT_CONFIG";
    const account = readAdminAccount(environment.RIO_ADMIN_ACCOUNT_FILE, environment.RIO_ADMIN_ACCOUNT_JSON);
    const candidate = (environment.RIO_ADMIN_CANDIDATE_ACCOUNT_FILE || environment.RIO_ADMIN_CANDIDATE_ACCOUNT_JSON)
      ? readAdminAccount(environment.RIO_ADMIN_CANDIDATE_ACCOUNT_FILE, environment.RIO_ADMIN_CANDIDATE_ACCOUNT_JSON)
      : undefined;
    phase = "DATABASE_CONFIG";
    const config = resolveAdminDatabase(environment);
    phase = "AWS_STORAGE";
    const signImage = environment.RIO_ADMIN_DB_MODE === "sydney-development" || imageRole
      ? createAdminImageSigner(environment.RIO_ADMIN_BUCKET_OWNER ?? "", undefined, imageRole, resolveDemoPhotoTarget(environment))
      : undefined;
    const sponsorStore = reusable && environment.RIO_ADMIN_DB_MODE==="sydney-live" ?
      sponsorStorage(environment.RIO_ADMIN_BUCKET_OWNER ?? "",resolveDemoPhotoTarget(environment)) : undefined;
    phase = "DATABASE_CONFIG";
    const judgingFlag = environment.RIO_ENABLE_JUDGING;
    if (judgingFlag !== undefined && judgingFlag !== "false" && judgingFlag !== "true") throw new Error("Invalid judging flag");
    const judgingConfig = judgingFlag === "true" ? (environment.RIO_ADMIN_DB_MODE === "local" ? (() => {
      const password = readRdsSecret(environment.RIO_JUDGING_DB_PASSWORD_FILE, environment.RIO_JUDGING_DB_PASSWORD).replace(/\r?\n$/, "");
      if (!password.trim() || /[\r\n\0]/.test(password)) throw new Error("Invalid judging credential");
      return { ...config, user: "rio_judging_writer", password, options: "-c search_path=public -c timezone=UTC" };
    })() : sydneyRdsDatabase(environment, official ? "rio_official_judging_writer" : "rio_judging_writer")) : undefined;
    phase = "DATABASE_CONNECT";
    db = new PrismaClient({ adapter: new PrismaPg({ ...config, max: 4, connectionTimeoutMillis: 5000 }) });
    judging = judgingConfig ? new PrismaClient({ adapter: new PrismaPg({ ...judgingConfig, max: 3, connectionTimeoutMillis: 5000 }) }) : undefined;
    if (candidate && judging && await judging.judge.findUnique({ where: { email: candidate.email }, select: { id: true } })) {
      throw new Error("The candidate administrator address belongs to a judge");
    }
    phase = "WORKFLOW_CONFIG";
    const corrections = official || demoDeadline !== undefined && environment.RIO_DEMO_CORRECTIONS_ENABLED === "true";
    const officialCompetitionId = official ? environment.RIO_OFFICIAL_COMPETITION_ID || null : undefined;
    if (officialCompetitionId && !competitionIdPattern.test(officialCompetitionId)) throw new Error("Invalid official competition ID");
    const app = createAdminApp({ db, judging, account, candidate, origin, signImage, gatewayToken: token, resultsPolicy: eventPolicy(environment), clientWorkflow, weeklyScoring,reusable,official,officialCompetitionId,
      demoDeadline, corrections, reviewSafeguards: corrections, reviewPhotos:true, sponsorStore });
    phase = "HTTP_LISTEN";
    const port = Number(environment.PORT ?? 4002);
    if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error("Invalid admin port");
    const host = environment.HOST || "127.0.0.1";
    featureEnabled(environment, "RIO_EVENT_PUBLICATION_ENABLED");
    server = app.listen(port, host, () => console.log(`RIO read-only admin API listening on ${host}:${port}`));
    server.on("error", () => {
      process.exitCode = 1;
      console.error("Could not start the isolated admin API.");
      void Promise.allSettled([db?.$disconnect(), judging?.$disconnect(), tunnel?.close()]);
    });
    process.once("SIGINT", shutdown);
    process.once("SIGTERM", shutdown);
  } catch (error) {
    await Promise.allSettled([db?.$disconnect(), judging?.$disconnect(), tunnel?.close()]);
    throw new AdminStartupPhaseError(phase, classifyAdminStartupError(phase, error));
  }
}

export function formatAdminStartupDiagnostic(error: unknown): string {
  if (error instanceof AdminStartupPhaseError) {
    return `RIO admin startup diagnostic: category=${error.category} phase=${error.phase}`;
  }
  return "RIO admin startup diagnostic: category=UNKNOWN phase=UNKNOWN";
}

if (import.meta.main) {
  try { await start(process.env); }
  catch (error) {
    console.error("The isolated admin API configuration is invalid.");
    console.error(formatAdminStartupDiagnostic(error));
    process.exitCode = 1;
  }
}
