import { PrismaPg } from "@prisma/adapter-pg";
import { sydneyRdsDatabase } from "../backend-config.js";
import { PrismaClient } from "../generated/prisma/client.js";

const configurationMessages = new Set([
  "Invalid official competition profile",
  "Invalid Sydney RDS role",
  "Invalid Sydney RDS configuration",
  "Invalid RDS configuration file",
  "Invalid RDS CA bundle",
  "Invalid RDS runtime credential",
]);

const networkCodes = new Set([
  "ENOTFOUND",
  "EAI_AGAIN",
  "ECONNREFUSED",
  "ECONNRESET",
  "ECONNABORTED",
  "ETIMEDOUT",
  "EHOSTUNREACH",
  "ENETUNREACH",
  "ESOCKETTIMEDOUT",
]);

const tlsCodes = new Set([
  "DEPTH_ZERO_SELF_SIGNED_CERT",
  "SELF_SIGNED_CERT_IN_CHAIN",
  "UNABLE_TO_VERIFY_LEAF_SIGNATURE",
  "UNABLE_TO_GET_ISSUER_CERT",
  "UNABLE_TO_GET_ISSUER_CERT_LOCALLY",
  "CERT_HAS_EXPIRED",
  "CERT_NOT_YET_VALID",
  "ERR_TLS_CERT_ALTNAME_INVALID",
]);

const authSqlStates = new Set(["28P01", "28000", "42501"]);

const allowedErrorCodes = new Set([
  ...networkCodes,
  ...tlsCodes,
  ...authSqlStates,
]);

export type RdsDiagnosticCategory =
  | "CONFIGURATION_ERROR"
  | "NETWORK_ERROR"
  | "TLS_ERROR"
  | "AUTHENTICATION_ERROR"
  | "DATABASE_ERROR";

function errorCode(error: unknown, seen = new Set<object>()): string {
  if (!error || typeof error !== "object" || seen.has(error)) return "";
  seen.add(error);
  const record = error as { code?: unknown; cause?: unknown; errors?: unknown };
  if (typeof record.code === "string" && record.code) return record.code;
  if (record.cause !== undefined) {
    const causeCode = errorCode(record.cause, seen);
    if (causeCode) return causeCode;
  }
  if (Array.isArray(record.errors)) {
    for (const nested of record.errors) {
      const nestedCode = errorCode(nested, seen);
      if (nestedCode) return nestedCode;
    }
  }
  return "";
}

/** Return an allowlisted network, TLS, or authentication code, or UNKNOWN. */
export function sanitizedRdsErrorCode(error: unknown): string {
  const code = errorCode(error);
  return allowedErrorCodes.has(code) ? code : "UNKNOWN";
}

/** Map startup and connection failures to sanitized categories without exposing raw error text. */
export function classifyRdsDiagnosticError(error: unknown): RdsDiagnosticCategory {
  if (error instanceof Error && configurationMessages.has(error.message)) {
    return "CONFIGURATION_ERROR";
  }
  const code = errorCode(error);
  if (authSqlStates.has(code)) return "AUTHENTICATION_ERROR";
  if (tlsCodes.has(code) || code.startsWith("ERR_TLS_") || code.startsWith("ERR_SSL_")) {
    return "TLS_ERROR";
  }
  if (networkCodes.has(code)) return "NETWORK_ERROR";
  if (error instanceof Error && /timeout|timed out|connection terminated/i.test(error.message)) {
    return "NETWORK_ERROR";
  }
  return "DATABASE_ERROR";
}

export async function checkRegistrationRds(environment: NodeJS.ProcessEnv = process.env): Promise<void> {
  let prisma: PrismaClient | undefined;
  try {
    const database = sydneyRdsDatabase(environment, "rio_official_photo_writer");
    prisma = new PrismaClient({
      adapter: new PrismaPg({
        ...database,
        options: "-c search_path=public -c timezone=UTC",
        connectionTimeoutMillis: 5000,
        query_timeout: 5000,
        max: 1,
      }),
    });
    await prisma.$queryRaw`SELECT 1`;
    console.log("RDS_CONNECTIVITY_OK");
  } catch (error) {
    console.error(classifyRdsDiagnosticError(error));
    console.error(sanitizedRdsErrorCode(error));
    process.exitCode = 1;
  } finally {
    await prisma?.$disconnect().catch(() => {});
  }
}

if (import.meta.main) {
  await checkRegistrationRds();
}
