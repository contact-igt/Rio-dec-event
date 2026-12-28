import { X509Certificate } from "node:crypto";
import { readFileSync, statSync } from "node:fs";
import { isAbsolute } from "node:path";
import { fromEnv, fromInstanceMetadata } from "@aws-sdk/credential-providers";
import { localRegistrationConnectionString } from "./local-registration-db.js";

const loopbackHosts = new Set(["localhost", "127.0.0.1", "[::1]"]);
const sydneyEndpoint = /^rio-kolam-db\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.ap-southeast-2\.rds\.amazonaws\.com$/;
const pgOverride = /^PG(?:HOST(?:ADDR)?|PORT|USER|DATABASE|OPTIONS|SERVICE(?:FILE)?|REPLICATION|PASSWORD|PASSFILE|SSL.*)$/i;

const featureFlags = {
  RIO_EVENT_PARTICIPANT_UPDATES_ENABLED: ["PARTICIPANT_UPDATES_DISABLED", "Participant Updates lookups will return 404."],
  RIO_EVENT_PUBLICATION_ENABLED: ["PUBLICATION_DISABLED", "Administrators cannot select or publish shortlists and winners."],
} as const;

// A missing flag is a valid configuration, so the service still starts, but the effect must be visible in its logs.
export function featureEnabled(environment: NodeJS.ProcessEnv, flag: keyof typeof featureFlags) {
  if (environment[flag] === "true") return true;
  const [code, effect] = featureFlags[flag];
  console.warn(`RIO startup warning: code=${code} ${flag} is not "true". ${effect}`);
  return false;
}

export function isolatedDemoDeadline(environment: NodeJS.ProcessEnv) {
  const value = environment.RIO_PASSWORDLESS_DEMO_UNTIL;
  if (value === undefined) return undefined;
  const deadline = Date.parse(value);
  if (environment.RIO_RDS_STAGE !== "client-demo" || environment.RIO_RDS_REGION !== "ap-southeast-2" ||
      environment.RIO_RDS_DATABASE !== "rio_kolam_client_demo" || !sydneyEndpoint.test(environment.RIO_RDS_HOST ?? "") ||
      !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/.test(value) || !Number.isFinite(deadline) ||
      new Date(deadline).toISOString().replace(".000Z", "Z") !== value) throw new Error("Invalid isolated demo configuration");
  return deadline;
}

export function officialCompetitionProfile(environment: NodeJS.ProcessEnv) {
  if (environment.RIO_RDS_STAGE !== "official") return false;
  if (environment.NODE_ENV !== "production" || environment.RIO_RDS_DATABASE !== "rio_kolam" ||
      environment.RIO_RDS_REGION !== "ap-southeast-2" || !sydneyEndpoint.test(environment.RIO_RDS_HOST ?? "") ||
      environment.RIO_PASSWORDLESS_DEMO_UNTIL !== undefined || environment.RIO_PRIVATE_REGISTRATION_EXPIRES_AT !== undefined) {
    throw new Error("Invalid official competition profile");
  }
  return true;
}

export function readRdsFile(path: string | undefined) {
  if (!path || !isAbsolute(path)) throw new Error("Invalid RDS configuration file");
  try {
    if (statSync(path).isFile()) return readFileSync(path, "utf8");
  } catch {
    // Avoid propagating credential file paths or operating system error details.
  }
  throw new Error("Invalid RDS configuration file");
}

export function awsCredentials(environment: NodeJS.ProcessEnv = process.env) {
  if (environment.AWS_ACCESS_KEY_ID?.trim() && environment.AWS_SECRET_ACCESS_KEY?.trim()) {
    return fromEnv();
  }
  return fromInstanceMetadata({ timeout: 1000, maxRetries: 1, ec2MetadataV1Disabled: true });
}

export function readRdsSecret(filePath: string | undefined, inlineValue: string | undefined) {
  if (filePath) return readRdsFile(filePath);
  if (inlineValue?.trim()) {
    return inlineValue.includes("\\n") && !inlineValue.includes("\n")
      ? inlineValue.replace(/\\n/g, "\n")
      : inlineValue;
  }
  throw new Error("Invalid RDS configuration file");
}

function readRdsCa(path: string | undefined, inlinePem?: string) {
  const bundle = readRdsSecret(path, inlinePem);
  const blocks = /-----BEGIN CERTIFICATE-----[\s\S]+?-----END CERTIFICATE-----/g;
  const certificates = bundle.match(blocks);
  if (certificates && !bundle.replace(blocks, "").trim()) {
    try {
      if (certificates.every((certificate) => new X509Certificate(certificate).ca)) return certificates;
    } catch {
      // Fail closed on malformed PEM.
    }
  }
  throw new Error("Invalid RDS CA bundle");
}

export function sydneyRdsDatabase(
  environment: NodeJS.ProcessEnv,
  user: "rio_runtime" | "rio_private_registration_test" | "rio_private_photo_test" | "rio_admin_reader" | "rio_admin_live_reader" | "rio_demo_photo_writer" | "rio_judging_writer" | "rio_official_admin_reader" | "rio_official_judging_writer" | "rio_official_photo_writer" = "rio_runtime",
) {
  const host = environment.RIO_RDS_HOST;
  const demo = environment.RIO_RDS_STAGE === "client-demo";
  const official = officialCompetitionProfile(environment);
  const officialRole = user==="rio_official_admin_reader" || user==="rio_official_judging_writer" || user==="rio_official_photo_writer";
  if (official !== officialRole) throw new Error("Invalid Sydney RDS role");
  const region = environment.RIO_RDS_REGION ?? "";
  const database = demo ? environment.RIO_RDS_DATABASE ?? "" : "rio_kolam";
  const target = demo && /^[a-z]{2}(?:-[a-z]+)+-\d+$/.test(region) && /^[a-z][a-z0-9_]{0,62}$/.test(database)
    ? new RegExp(`^[a-z0-9][a-z0-9-]*\\.[a-z0-9][a-z0-9-]*\\.${region}\\.rds\\.amazonaws\\.com$`)
    : undefined;
  if (environment.NODE_ENV !== "production" || !host || host !== host.trim() ||
      (demo ? !target?.test(host) || !["rio_demo_photo_writer", "rio_admin_live_reader", "rio_judging_writer"].includes(user)
        : !official && (environment.RIO_RDS_STAGE !== "sydney-development" || !sydneyEndpoint.test(host) || user === "rio_demo_photo_writer")) ||
      environment.DATABASE_URL?.trim() || environment.MIGRATION_DATABASE_URL?.trim() ||
      environment.FRONTEND_ORIGIN?.trim() || environment.NODE_TLS_REJECT_UNAUTHORIZED === "0" ||
      Object.entries(environment).some(([name, value]) => value && pgOverride.test(name))) {
    throw new Error("Invalid Sydney RDS configuration");
  }

  const ca = readRdsCa(environment.RIO_RDS_CA_FILE, environment.RIO_RDS_CA_PEM);
  const passwordFiles: Record<typeof user, [string | undefined, string | undefined]> = {
    rio_runtime: [environment.RIO_RDS_RUNTIME_PASSWORD_FILE, environment.RIO_RDS_RUNTIME_PASSWORD],
    rio_private_registration_test: [environment.RIO_PRIVATE_RDS_PASSWORD_FILE, environment.RIO_PRIVATE_RDS_PASSWORD],
    rio_private_photo_test: [environment.RIO_PRIVATE_PHOTO_RDS_PASSWORD_FILE, environment.RIO_PRIVATE_PHOTO_RDS_PASSWORD],
    rio_demo_photo_writer: [environment.RIO_PRIVATE_PHOTO_RDS_PASSWORD_FILE, environment.RIO_PRIVATE_PHOTO_RDS_PASSWORD],
    rio_admin_reader: [environment.RIO_ADMIN_DB_PASSWORD_FILE, environment.RIO_ADMIN_DB_PASSWORD],
    rio_admin_live_reader: [environment.RIO_ADMIN_DB_PASSWORD_FILE, environment.RIO_ADMIN_DB_PASSWORD],
    rio_judging_writer: [environment.RIO_JUDGING_DB_PASSWORD_FILE, environment.RIO_JUDGING_DB_PASSWORD],
    rio_official_photo_writer: [environment.RIO_PRIVATE_PHOTO_RDS_PASSWORD_FILE, environment.RIO_PRIVATE_PHOTO_RDS_PASSWORD],
    rio_official_admin_reader: [environment.RIO_ADMIN_DB_PASSWORD_FILE, environment.RIO_ADMIN_DB_PASSWORD],
    rio_official_judging_writer: [environment.RIO_JUDGING_DB_PASSWORD_FILE, environment.RIO_JUDGING_DB_PASSWORD],
  };
  const [passwordFile, inlinePassword] = passwordFiles[user];
  const password = readRdsSecret(passwordFile, inlinePassword).replace(/\r?\n$/, "");
  if (!password.trim() || /[\r\n\0]/.test(password)) throw new Error("Invalid RDS runtime credential");

  const tunnel = environment.RIO_RDS_SSH_TUNNEL === "true";
  if (environment.RIO_RDS_SSH_TUNNEL !== undefined && environment.RIO_RDS_SSH_TUNNEL !== "false" && !tunnel) {
    throw new Error("Invalid Sydney RDS configuration");
  }
  const tunnelPort = tunnel ? Number(environment.RIO_RDS_TUNNEL_PORT ?? 15432) : 5432;
  if (!Number.isInteger(tunnelPort) || tunnelPort < 1 || tunnelPort > 65535) {
    throw new Error("Invalid Sydney RDS configuration");
  }

  // Structured pg options keep URL parameters from replacing TLS or the approved target.
  return {
    host: tunnel ? "127.0.0.1" : host,
    port: tunnelPort,
    user,
    database,
    password,
    options: "-c search_path=public",
    ssl: { ca, rejectUnauthorized: true, servername: host },
  };
}

export function resolveBackendConfiguration(environment: NodeJS.ProcessEnv = process.env) {
  const port = Number(environment.PORT ?? 4000);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error("Invalid port");

  const mode = environment.RIO_DATABASE_MODE ?? "local";
  if (mode === "rds") {
    return { port, database: sydneyRdsDatabase(environment), frontendOrigin: undefined, registrationEnabled: false };
  }
  if (mode !== "local") throw new Error("Invalid database mode");

  const production = environment.NODE_ENV === "production";
  const configuredOrigin = environment.FRONTEND_ORIGIN?.trim() || (production ? undefined : "http://localhost:3000");
  const origin = configuredOrigin ? new URL(configuredOrigin) : undefined;
  if (origin && (!["http:", "https:"].includes(origin.protocol) ||
      (production && origin.protocol !== "https:") || origin.origin !== configuredOrigin)) {
    throw new Error("Invalid frontend origin");
  }

  const registrationEnabled = environment.NODE_ENV === "development" && environment.ENABLE_LOCAL_REGISTRATION === "true";
  if (registrationEnabled && (!origin || origin.protocol !== "http:" || !loopbackHosts.has(origin.hostname))) {
    throw new Error("Invalid local registration configuration");
  }

  const url = environment.DATABASE_URL?.trim();
  const database = url ? {
    connectionString: registrationEnabled ? localRegistrationConnectionString(url, environment) : url,
  } : undefined;
  return { port, database, frontendOrigin: origin?.origin, registrationEnabled };
}
