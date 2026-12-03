import { timingSafeEqual } from "node:crypto";
import express, { type RequestHandler } from "express";
import { PrismaPg } from "@prisma/adapter-pg";
import { readRdsFile, sydneyRdsDatabase } from "./backend-config.js";
import { PrismaClient } from "./generated/prisma/client.js";
import { registrationRouter, type Participants } from "./registration.js";

const port = 4001;
const host = "127.0.0.1";
const operatorOrigin = "http://127.0.0.1:4401";
const fictionalNumber = /^\+120255501\d{2}$/;
const utcTimestamp = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/;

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
  const database = sydneyRdsDatabase(environment, "rio_private_registration_test");

  const token = readRdsFile(environment.RIO_PRIVATE_REGISTRATION_TOKEN_FILE).replace(/\r?\n$/, "");
  if (!/^[A-Za-z0-9_-]{43}$/.test(token) || Buffer.from(token, "base64url").toString("base64url") !== token) {
    throw new Error("Invalid private registration credential");
  }
  const numbers = readRdsFile(environment.RIO_PRIVATE_REGISTRATION_FIXTURES_FILE)
    .replace(/\r?\n$/, "").split(/\r?\n/);
  const fixtures = new Set(numbers);
  if (fixtures.size !== numbers.length || numbers.some((number) => !fictionalNumber.test(number))) {
    throw new Error("Invalid private registration fixtures");
  }
  return { host, port, database, token, fixtures, expiresAt };
}

export function createPrivateRegistrationApp(
  participants: Participants,
  { token, fixtures, expiresAt }: { token: string; fixtures: ReadonlySet<string>; expiresAt: number },
  now = Date.now,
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

  app.use("/api/registrations", (request, response, next) => {
    response.set("Cache-Control", "no-store");
    const presented = Buffer.from(request.get("Authorization") ?? "");
    if (presented.length !== expected.length || !timingSafeEqual(presented, expected)) {
      response.set("WWW-Authenticate", "Bearer").status(401).json({ code: "UNAUTHORIZED" });
      return;
    }
    next();
  }, requireActiveWindow, registrationRouter(operatorOrigin, participants, {
    requireActiveWindow,
    allowFixture: (details) =>
      fixtures.has(details.whatsapp) && details.name === "RIO Synthetic Participant" &&
      details.relationName === "RIO Synthetic Relation" && details.age === 30 &&
      details.locality === "RIO Test Locality" && details.address === "RIO Test Address" &&
      (details.email === "" || details.email === "rio-test@example.com"),
  }));
  return app;
}

function start() {
  const config = resolvePrivateRegistrationConfiguration();
  const prisma = new PrismaClient({
    adapter: new PrismaPg({ ...config.database, connectionTimeoutMillis: 2000, query_timeout: 2000, max: 2 }),
  });
  const app = createPrivateRegistrationApp(prisma.participant, config);
  const server = app.listen(config.port, config.host, () => {
    console.log(`RIO private registration listening at http://${config.host}:${config.port}`);
  });
  server.on("error", () => {
    console.error("RIO private registration could not listen.");
    process.exitCode = 1;
    void prisma.$disconnect().catch(() => {});
  });
  const shutdown = () => {
    server.close(() => {
      void prisma.$disconnect().catch(() => {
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
