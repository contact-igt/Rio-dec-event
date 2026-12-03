import { timingSafeEqual } from "node:crypto";
import express, { type RequestHandler, type Router } from "express";
import { PrismaPg } from "@prisma/adapter-pg";
import { readRdsFile, sydneyRdsDatabase } from "./backend-config.js";
import { PrismaClient } from "./generated/prisma/client.js";
import { registrationRouter, type Participants } from "./registration.js";
import { privatePhotoRoutes, privatePhotoUuid } from "./private-photo-routes.js";
import { createPrivatePhotoStorage } from "./private-photo-storage.js";
import { createPrivatePhotoSubmissions, type DemoParticipant } from "./private-photo-submissions.js";

const port = 4001;
const host = "127.0.0.1";
const operatorOrigin = "http://127.0.0.1:4401";
const fictionalNumber = /^\+120255501\d{2}$/;
const utcTimestamp = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/;

function approvedSyntheticParticipant(fixtures: ReadonlySet<string>, details: DemoParticipant) {
  return fixtures.has(details.whatsapp) && details.name === "RIO Synthetic Participant" &&
    details.relationName === "RIO Synthetic Relation" && details.age === 30 &&
    details.locality === "RIO Test Locality" && details.address === "RIO Test Address" &&
    (details.email === null || details.email === "" || details.email === "rio-test@example.com");
}

function approvedFlexibleDemoParticipant(details: DemoParticipant) {
  return fictionalNumber.test(details.whatsapp) &&
    details.name.trim().length > 0 &&
    details.relationName.trim().length > 0 &&
    Number.isInteger(details.age) && details.age >= 18 &&
    details.locality.trim().length > 0 &&
    details.address.trim().length > 0;
}

function allowDemoParticipant(fixtures: ReadonlySet<string>, flexibleSynthetic: boolean, details: DemoParticipant) {
  return flexibleSynthetic
    ? approvedFlexibleDemoParticipant(details)
    : approvedSyntheticParticipant(fixtures, details);
}

export function resolvePrivateRegistrationConfiguration(environment: NodeJS.ProcessEnv = process.env) {
  if (environment.ENABLE_PRIVATE_RDS_REGISTRATION !== "true" || environment.RIO_DATABASE_MODE !== "rds" ||
      (environment.PORT !== undefined && environment.PORT !== String(port)) ||
      (environment.ENABLE_LOCAL_REGISTRATION && environment.ENABLE_LOCAL_REGISTRATION !== "false") ||
      environment.RIO_RDS_RUNTIME_PASSWORD_FILE) {
    throw new Error("Invalid private registration configuration");
  }
  const deadline = environment.RIO_PRIVATE_REGISTRATION_EXPIRES_AT;
  const expiresAt = deadline && utcTimestamp.test(deadline) ? Date.parse(deadline) : NaN;
  if (!Number.isFinite(expiresAt) || expiresAt <= Date.now() ||
      new Date(expiresAt).toISOString().replace(".000Z", "Z") !== deadline) {
    throw new Error("Invalid private registration deadline");
  }
  const uploadMode = environment.ENABLE_PRIVATE_S3_UPLOADS;
  if (uploadMode !== undefined && uploadMode !== "false" && uploadMode !== "true") {
    throw new Error("Invalid private photo upload opt-in");
  }
  let uploads: { roundId: string; bucketOwner: string } | undefined;
  if (uploadMode === "true") {
    const roundId = environment.RIO_PRIVATE_PHOTO_ROUND_ID;
    const bucketOwner = environment.RIO_PRIVATE_PHOTO_BUCKET_OWNER;
    if (!roundId || !privatePhotoUuid.test(roundId) || !bucketOwner || !/^\d{12}$/.test(bucketOwner) ||
        environment.RIO_PRIVATE_RDS_PASSWORD_FILE) throw new Error("Invalid private photo upload configuration");
    uploads = { roundId, bucketOwner };
  }
  const flexibleFlag = environment.RIO_PRIVATE_DEMO_FLEXIBLE_SYNTHETIC;
  if (flexibleFlag !== undefined && flexibleFlag !== "false" && flexibleFlag !== "true") {
    throw new Error("Invalid flexible demo configuration");
  }
  const flexibleSynthetic = flexibleFlag === "true";
  if (flexibleSynthetic && !uploads) {
    throw new Error("Flexible demo mode requires private photo uploads");
  }
  const database = sydneyRdsDatabase(environment, uploads ? "rio_private_photo_test" : "rio_private_registration_test");

  const token = readRdsFile(environment.RIO_PRIVATE_REGISTRATION_TOKEN_FILE).replace(/\r?\n$/, "");
  if (!/^[A-Za-z0-9_-]{43}$/.test(token) || Buffer.from(token, "base64url").toString("base64url") !== token) {
    throw new Error("Invalid private registration credential");
  }
  const fixturesPath = environment.RIO_PRIVATE_REGISTRATION_FIXTURES_FILE;
  let fixtures = new Set<string>();
  if (!flexibleSynthetic || fixturesPath?.trim()) {
    const numbers = readRdsFile(fixturesPath)
      .replace(/\r?\n$/, "").split(/\r?\n/);
    fixtures = new Set(numbers);
    if (fixtures.size !== numbers.length || numbers.some((number) => !fictionalNumber.test(number))) {
      throw new Error("Invalid private registration fixtures");
    }
  }
  return { host, port, database, token, fixtures, expiresAt, uploads, flexibleSynthetic };
}

export function createPrivateRegistrationApp(
  participants: Participants,
  { token, fixtures, expiresAt, flexibleSynthetic = false }: {
    token: string; fixtures: ReadonlySet<string>; expiresAt: number; flexibleSynthetic?: boolean;
  },
  now = Date.now,
  uploads?: Router,
) {
  const app = express();
  app.disable("x-powered-by");
  app.disable("etag");
  const expected = Buffer.from(`Bearer ${token}`);
  const requireActiveWindow: RequestHandler = (_request, response, next) => {
    if (now() >= expiresAt) {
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
    requireActiveWindow,
    allowFixture: (details) => allowDemoParticipant(fixtures, flexibleSynthetic, details),
  }));
  if (uploads) app.use("/api/private-photo-submissions", authenticate, requireActiveWindow, uploads);
  return app;
}

function start() {
  const config = resolvePrivateRegistrationConfiguration();
  const prisma = new PrismaClient({
    adapter: new PrismaPg({ ...config.database, connectionTimeoutMillis: 2000, query_timeout: 2000, max: 2 }),
  });
  const submissions = config.uploads && createPrivatePhotoSubmissions({
    prisma,
    storage: createPrivatePhotoStorage(config.uploads.bucketOwner),
    roundId: config.uploads.roundId,
    allowParticipant: (details) => allowDemoParticipant(config.fixtures, config.flexibleSynthetic, details),
  });
  const routes = config.uploads && submissions && privatePhotoRoutes(submissions, {
    token: config.token, roundId: config.uploads.roundId, expiresAt: config.expiresAt, origin: operatorOrigin, now: Date.now,
  });
  const app = createPrivateRegistrationApp(prisma.participant, config, Date.now, routes);
  const server = app.listen(config.port, config.host, () => {
    console.log(`RIO private registration listening at http://${config.host}:${config.port}`);
  });
  let sweep: Promise<void> | undefined;
  const cleanup = submissions && setInterval(() => {
    if (sweep || Date.now() >= config.expiresAt) return;
    sweep = submissions.reconcileExpired().then((failures) => {
      if (failures) console.error("Private photo cleanup will retry.");
    }).catch(() => {
      console.error("Private photo cleanup will retry.");
    }).finally(() => { sweep = undefined; });
  }, 15_000);
  cleanup?.unref();
  if (submissions) server.requestTimeout = 30_000;
  server.on("error", () => {
    clearInterval(cleanup);
    console.error("RIO private registration could not listen.");
    process.exitCode = 1;
    void prisma.$disconnect().catch(() => {});
  });
  const shutdown = () => {
    clearInterval(cleanup);
    server.close(() => {
      void Promise.resolve(sweep).then(() => prisma.$disconnect()).catch(() => {
        process.exitCode = 1;
      });
    });
  };
  process.once("SIGINT", shutdown);
  process.once("SIGTERM", shutdown);
}

if (import.meta.main) {
  try {
    start();
  } catch {
    console.error("RIO private registration configuration is invalid.");
    process.exitCode = 1;
  }
}
