import { readFileSync, statSync } from "node:fs";
import { createHmac, timingSafeEqual } from "node:crypto";
import type { Server } from "node:http";
import { isAbsolute, join, resolve } from "node:path";
import Busboy from "busboy";
import express, { type ErrorRequestHandler, type Request, type RequestHandler } from "express";
import { normalizePrivateDemoMobile } from "./registration.js";
import { isolatedDemoDeadline, officialCompetitionProfile, readRdsSecret } from "./backend-config.js";
import { isParticipantId, legacyParticipantId } from "./participant-id.js";
import { boundedPhotoUpload } from "./bounded-photo-upload.js";

const loopbackHosts = new Set(["127.0.0.1", "localhost", "[::1]"]);
const railwayInternalHost = /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)*\.railway\.internal$/;
const reservedPorts = new Set([3001, 4000, 4001, 4002, 4401, 4402]);
const defaultPort = 4300;
const defaultUpstreamBaseUrl = "http://127.0.0.1:4401";
const megabyte = 1024 * 1024;
// Railway closes any request whose body takes longer than five minutes, so a longer limit here would have no effect.
const uploadReceiveMs = 300_000;
const uploadIdleMs = 60_000;
const requestReceiveMs = 65_000;
const approvedIpGateway = "https://13.239.85.156";
const officialSiteOrigins = [
  "https://event.riochildrenshospital.com",
  "https://rio-dec-event.vercel.app",
];
import { resolvePhotoLimitBytes, standardPhotoBytes, multipartPhotoLimit } from "./photo-upload-limits.js";

const uuidV4Pattern = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const registrationAllowedFields = new Set([
  "fullName", "relation", "age", "whatsapp", "email", "locality", "address", "accepted", "eligible", "instagramConfirmed", "instagramProfileUrl", "photoUsageConsent",
]);

class AdapterError extends Error {
  constructor(readonly status: number, readonly code: string, message: string) {
    super(message);
  }
}

export type PrivateWebsiteAdapterConfig = {
  host: "127.0.0.1" | "0.0.0.0";
  port: number;
  adapterOrigin?: string;
  allowedOrigins?: string[];
  upstreamBaseUrl: string;
  upstreamOrigin: string;
  adminBaseUrl?: string;
  operatorToken: string;
  staticDir: string;
  participantWorkflow?: boolean;
  indianMobiles?: boolean;
  clientWorkflow?: boolean;
  maxPhotoBytes?: number;
  hosted?: { gatewayOrigin: string; token: string; returningKey: string; demoDeadline?: number; recovery?: boolean; official?: boolean };
};

type ParsedSubmissionForm = {
  publicId: string;
  kolam: { body: Buffer; mimeType: "image/jpeg" | "image/png"; filename: string };
  verification: { body: Buffer; mimeType: "image/jpeg" | "image/png"; filename: string };
};

function parseInternalHttpOrigin(raw: string | undefined, label: string, allowRailwayInternal = false) {
  let url: URL;
  try {
    url = new URL(raw ?? "");
  } catch {
    throw new Error(`Invalid ${label}`);
  }
  const hostname = url.hostname.toLowerCase();
  const allowedHost = loopbackHosts.has(hostname) || (allowRailwayInternal && railwayInternalHost.test(hostname));
  if (url.protocol !== "http:" || !allowedHost ||
      url.username || url.password || url.pathname !== "/" || url.search || url.hash || url.origin !== raw) {
    throw new Error(`Invalid ${label}`);
  }
  return url.origin;
}

function readCanonicalOperatorToken(environment: NodeJS.ProcessEnv) {
  const tokenFile = environment.RIO_PRIVATE_OPERATOR_TOKEN_FILE?.trim();
  const inlineToken = environment.RIO_PRIVATE_OPERATOR_TOKEN?.trim();
  if ((tokenFile && inlineToken) || (!tokenFile && !inlineToken)) {
    throw new Error("Configure exactly one private operator token source");
  }
  let raw = inlineToken ?? "";
  if (tokenFile) {
    if (!isAbsolute(tokenFile)) throw new Error("Invalid private operator token path");
    try {
      if (!statSync(tokenFile).isFile()) throw new Error("Invalid private operator token path");
      raw = readFileSync(tokenFile, "utf8");
    } catch {
      throw new Error("Invalid private operator token file");
    }
  }
  const token = raw.replace(/\r?\n$/, "");
  if (!/^[A-Za-z0-9_-]{43}$/.test(token) || Buffer.from(token, "base64url").toString("base64url") !== token) {
    throw new Error("Invalid private operator token format");
  }
  return token;
}

export function resolvePrivateWebsiteAdapterConfiguration(
  environment: NodeJS.ProcessEnv = process.env,
): PrivateWebsiteAdapterConfig {
  if (environment.ENABLE_PRIVATE_WEBSITE_ADAPTER !== "true") {
    throw new Error("Private website adapter is disabled");
  }
  if (environment.HOST !== undefined && environment.HOST !== "127.0.0.1" && environment.HOST !== "0.0.0.0") {
    throw new Error("Invalid private website adapter host");
  }
  const host: "127.0.0.1" | "0.0.0.0" = environment.HOST === "0.0.0.0" ? "0.0.0.0" : "127.0.0.1";
  const allowRailwayInternal = host === "0.0.0.0";
  const rawPort = environment.RIO_PRIVATE_ADAPTER_PORT?.trim() || environment.PORT?.trim() || String(defaultPort);
  const port = Number(rawPort);
  if (!Number.isInteger(port) || port < 1 || port > 65535 || reservedPorts.has(port)) {
    throw new Error("Invalid private website adapter port");
  }
  const upstreamBaseUrl = parseInternalHttpOrigin(
    environment.RIO_PRIVATE_API_BASE_URL?.trim() || defaultUpstreamBaseUrl,
    "upstream base URL",
    allowRailwayInternal,
  );
  const upstreamOrigin = parseInternalHttpOrigin(
    environment.RIO_PRIVATE_API_ORIGIN?.trim() || defaultUpstreamBaseUrl,
    "upstream origin",
    allowRailwayInternal,
  );
  const rawAdminBaseUrl = environment.RIO_ADMIN_API_BASE_URL?.trim();
  const adminBaseUrl = rawAdminBaseUrl
    ? parseInternalHttpOrigin(rawAdminBaseUrl, "admin API base URL", allowRailwayInternal)
    : undefined;
  const operatorToken = readCanonicalOperatorToken(environment);
  const staticDir = resolve(
    environment.RIO_PRIVATE_WEBSITE_STATIC_DIR?.trim() || join(import.meta.dirname, "../../frontend/out"),
  );
  let hasIndex = false;
  try {
    hasIndex = statSync(staticDir).isDirectory() && statSync(join(staticDir, "index.html")).isFile();
  } catch {
    hasIndex = false;
  }
  const workflow = environment.RIO_PRIVATE_WEBSITE_PARTICIPANT_WORKFLOW === "true";
  const mobileFlag = environment.RIO_PRIVATE_WEBSITE_INDIAN_MOBILES;
  const indianMobiles = mobileFlag === "true";
  if ((mobileFlag !== undefined && mobileFlag !== "false" && !indianMobiles) || (indianMobiles && !workflow)) {
    throw new Error("Invalid private mobile configuration");
  }
  const configuredOrigin = environment.RIO_PRIVATE_WEBSITE_HTTPS_ORIGIN;
  let adapterOrigin = `http://127.0.0.1:${port}`;
  if (configuredOrigin) {
    const url = new URL(configuredOrigin);
    if (!workflow || url.protocol !== "https:" || url.origin !== configuredOrigin) throw new Error("Invalid private HTTPS adapter origin");
    adapterOrigin = url.origin;
  }
  const gatewayOrigin = environment.RIO_PRIVATE_WEBSITE_GATEWAY_ORIGIN;
  const gatewayTokenFile = environment.RIO_PRIVATE_WEBSITE_GATEWAY_TOKEN_FILE;
  const inlineGatewayToken = environment.RIO_REGISTRATION_PROXY_TOKEN?.trim();
  let hosted: PrivateWebsiteAdapterConfig["hosted"];
  const returningKeyFile = environment.RIO_PRIVATE_WEBSITE_RETURNING_KEY_FILE;
  const inlineReturningKey = environment.RIO_WEBSITE_RETURNING_KEY?.trim();
  const demoDeadline = isolatedDemoDeadline(environment);
  const official = officialCompetitionProfile(environment);
  if (gatewayOrigin !== undefined || gatewayTokenFile !== undefined || inlineGatewayToken !== undefined ||
      returningKeyFile !== undefined || inlineReturningKey !== undefined) {
    const origin = new URL(gatewayOrigin ?? "");
    const site = new URL(adapterOrigin);
    const dnsName = /^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$/;
    const ec2HostedValid = port === defaultPort && upstreamBaseUrl === "http://127.0.0.1:4001" &&
      upstreamOrigin === defaultUpstreamBaseUrl;
    if (!workflow || !indianMobiles || (!allowRailwayInternal && !ec2HostedValid) ||
        (gatewayTokenFile && inlineGatewayToken) || (!gatewayTokenFile && !inlineGatewayToken) ||
        (returningKeyFile && inlineReturningKey) || (!returningKeyFile && !inlineReturningKey) ||
        (gatewayTokenFile && !isAbsolute(gatewayTokenFile)) ||
        origin.origin !== gatewayOrigin || origin.protocol !== "https:" || site.protocol !== "https:" ||
        origin.port || site.port || (gatewayOrigin !== approvedIpGateway && !dnsName.test(origin.hostname)) ||
        !dnsName.test(site.hostname) || origin.origin === site.origin) {
      throw new Error("Invalid hosted registration adapter configuration");
    }
    const token = readRdsSecret(gatewayTokenFile, inlineGatewayToken).replace(/\r?\n$/, "");
    const returningKey = readRdsSecret(returningKeyFile, inlineReturningKey).replace(/\r?\n$/, "");
    if (!/^[a-f0-9]{64}$/.test(token) || !/^[A-Za-z0-9_-]{43}$/.test(returningKey) ||
        Buffer.from(returningKey, "base64url").toString("base64url") !== returningKey || returningKey === operatorToken) {
      throw new Error("Invalid hosted registration credentials");
    }
    hosted = { gatewayOrigin, token, returningKey, demoDeadline,official,
      recovery: official || demoDeadline !== undefined && environment.RIO_DEMO_CORRECTIONS_ENABLED === "true" };
  }
  const allowedOriginSet = new Set<string>([adapterOrigin]);
  if (hosted && official && officialSiteOrigins.includes(adapterOrigin)) {
    for (const officialOrigin of officialSiteOrigins) allowedOriginSet.add(officialOrigin);
  }
  if (!hosted && (official || demoDeadline !== undefined)) throw new Error("Isolated demo requires the hosted adapter");
  if (!hosted && !hasIndex) throw new Error("Static export directory is missing index.html");
  const clientWorkflow = environment.RIO_CLIENT_WORKFLOW === "true";
  if (official && !clientWorkflow || clientWorkflow && demoDeadline === undefined && !official) throw new Error("Client workflow requires the isolated demo");

  return {
    host,
    port,
    adapterOrigin,
    ...(hosted ? { allowedOrigins: [...allowedOriginSet] } : {}),
    upstreamBaseUrl,
    upstreamOrigin,
    adminBaseUrl,
    operatorToken,
    staticDir,
    participantWorkflow: workflow,
    indianMobiles,
    clientWorkflow,
    maxPhotoBytes: resolvePhotoLimitBytes(environment, standardPhotoBytes),
    hosted,
  };
}

function parseMultipartSubmission(body: Buffer, contentType: string, maximumPhotoBytes: number): Promise<ParsedSubmissionForm> {
  const cap = maximumPhotoBytes / (1024 * 1024);
  return new Promise((resolveForm, rejectForm) => {
    const fail = (status: number, code: string, message: string) => rejectForm(new AdapterError(status, code, message));
    let publicId: string | undefined;
    let kolam: ParsedSubmissionForm["kolam"] | undefined;
    let verification: ParsedSubmissionForm["verification"] | undefined;
    let settled = false;
    const rejectOnce = (status: number, code: string, message: string) => {
      if (settled) return;
      settled = true;
      fail(status, code, message);
    };

    try {
      const parser = Busboy({
        headers: { "content-type": contentType },
        limits: { fields: 1, files: 2, parts: 4, fieldSize: 128, fileSize: maximumPhotoBytes + 1 },
      });
      parser.on("field", (name, value, info) => {
        if (name !== "publicId" || info.valueTruncated || publicId !== undefined) {
          rejectOnce(400, "INVALID_REQUEST", "The photo submission request is invalid.");
          return;
        }
        publicId = value.trim();
      });
      parser.on("file", (name, file, info) => {
        file.on("error", () => rejectOnce(400, "TWO_PHOTOS_REQUIRED", "Upload both required photographs."));
        if ((name !== "kolam" && name !== "verification") ||
            (name === "kolam" && kolam) || (name === "verification" && verification) ||
            !["binary", "7bit", "8bit"].includes(info.encoding)) {
          file.resume();
          rejectOnce(400, "TWO_PHOTOS_REQUIRED", "Upload exactly one Kolam and one verification photograph.");
          return;
        }
        if (info.mimeType !== "image/jpeg" && info.mimeType !== "image/png") {
          file.resume();
          rejectOnce(415, "PHOTO_TYPE_UNSUPPORTED", "Only JPEG or PNG photographs are accepted.");
          return;
        }
        const mimeType: "image/jpeg" | "image/png" = info.mimeType;
        const chunks: Buffer[] = [];
        let size = 0;
        file.on("limit", () => {
          rejectOnce(413, "PHOTO_TOO_LARGE", `Each photograph must be ${cap} MB or smaller.`);
        });
        file.on("data", (chunk: Buffer) => {
          size += chunk.length;
          if (size <= maximumPhotoBytes) chunks.push(chunk);
        });
        file.on("end", () => {
          if (settled) return;
          if (size === 0 || size > maximumPhotoBytes) {
            rejectOnce(413, "PHOTO_TOO_LARGE", `Each photograph must be non-empty and ${cap} MB or smaller.`);
            return;
          }
          const photo = {
            body: Buffer.concat(chunks),
            mimeType,
            filename: info.filename ?? "",
          };
          if (name === "kolam") kolam = photo;
          else verification = photo;
        });
      });
      for (const event of ["error", "fieldsLimit", "filesLimit", "partsLimit"]) {
        parser.on(event, () => rejectOnce(400, "TWO_PHOTOS_REQUIRED", "Upload exactly one Kolam and one verification photograph."));
      }
      parser.on("close", () => {
        if (settled) return;
        if (!isParticipantId(publicId)) {
          rejectOnce(400, "PARTICIPANT_REFERENCE_REQUIRED", "Complete participant registration before uploading photographs.");
          return;
        }
        if (!kolam || !verification) {
          rejectOnce(400, "TWO_PHOTOS_REQUIRED", "Select both required photographs before submitting.");
          return;
        }
        settled = true;
        resolveForm({ publicId, kolam, verification });
      });
      parser.end(body);
    } catch {
      rejectOnce(400, "TWO_PHOTOS_REQUIRED", "Upload both required photographs.");
    }
  });
}

async function readJsonSafe(response: Response) {
  try {
    const parsed: unknown = await response.json();
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? parsed as Record<string, unknown>
      : undefined;
  } catch {
    return undefined;
  }
}

function mapSubmissionError(status: number, code: unknown, cap: number): { status: number; code: string; message: string } {
  if (code === "FINAL_NOT_ELIGIBLE") return { status: 403, code, message: "Only published shortlisted participants may enter the final round." };
  if (status === 401 || status === 403) {
    return {
      status: 401,
      code: "OPERATOR_SESSION_EXPIRED",
      message: "Private operator session or upload grant expired. Your registration is saved; retry when the session is active.",
    };
  }
  if (status === 404 || code === "FIXTURE_NOT_FOUND") {
    return {
      status: 404,
      code: "PARTICIPANT_NOT_FOUND",
      message: "The registered participant reference could not be verified for this test window.",
    };
  }
  if (status === 409) {
    if (code === "DUPLICATE_KOLAM") {
      return {
        status: 409,
        code: "DUPLICATE_KOLAM",
        message: "This Kolam photograph was already submitted in the current round. Choose a different Kolam photograph and retry.",
      };
    }
    if (code === "DAILY_LIMIT_REACHED") return { status: 409, code, message: "You already submitted an entry today. Your allowance resets at midnight IST." };
    if (code === "FINAL_LIMIT_REACHED") return { status: 409, code, message: "You have already submitted your final-round entry." };
    if (code === "ENTRY_DATE_CHANGED") return { status: 409, code, message: "The IST date changed during upload. Submit the photos again." };
    if (code === "WEEKLY_LIMIT_REACHED") {
      return {
        status: 409,
        code: "WEEKLY_LIMIT_REACHED",
        message: "This participant has already reached the 2-entry limit for the current weekly round.",
      };
    }
    if (code === "ROUND_CLOSED") {
      return {
        status: 409,
        code: "ROUND_CLOSED",
        message: "No weekly competition round is currently open for photo submissions.",
      };
    }
    if (code === "UPLOAD_KEY_CONFLICT") {
      return {
        status: 409,
        code: "UPLOAD_KEY_CONFLICT",
        message: "Your retry reference did not match the previous photographs. Retry with a fresh upload attempt.",
      };
    }
    if (code === "RESERVATION_EXPIRED") {
      return {
        status: 409,
        code: "RESERVATION_EXPIRED",
        message: "The upload reservation expired before completion. Retry uploading your photographs without registering again.",
      };
    }
  }
  if (status === 413 || code === "PHOTO_TOO_LARGE") {
    return {
      status: 413,
      code: "PHOTO_TOO_LARGE",
      message: `Each photograph must be ${cap} MB or smaller.`,
    };
  }
  if (status === 415 || code === "PHOTO_TYPE_UNSUPPORTED") {
    return {
      status: 415,
      code: "PHOTO_TYPE_UNSUPPORTED",
      message: "Only valid JPEG or PNG photographs are accepted.",
    };
  }
  if (code === "IDENTICAL_PHOTOS") {
    return { status: 422, code, message: "Choose different images for Kolam Photo and Person with Kolam." };
  }
  if (code === "PERSON_NOT_DETECTED") {
    return { status: 422, code, message: "No person detected. Please upload a photo of yourself with your Kolam." };
  }
  if (code === "PERSON_CHECK_INCONCLUSIVE" || code === "PERSON_CHECK_UNAVAILABLE") {
    return { status: code === "PERSON_CHECK_UNAVAILABLE" ? 503 : 422, code,
      message: "Could not verify this photo. Retry or choose a clearer Person with Kolam photo." };
  }
  if (status === 422 || code === "PHOTO_INVALID") {
    return {
      status: 422,
      code: "PHOTO_INVALID",
      message: "One of the selected photographs could not be processed as a valid JPEG or PNG image. Choose another file and retry.",
    };
  }
  if (status === 429 || code === "PHOTO_UPLOAD_BUSY") {
    return {
      status: 429,
      code: "PHOTO_UPLOAD_BUSY",
      message: "Another photo upload is currently in progress. Wait a moment and retry.",
    };
  }
  if (status === 400) {
    return {
      status: 400,
      code: typeof code === "string" ? code : "INVALID_REQUEST",
      message: "Select two valid photographs before submitting.",
    };
  }
  return {
    status: 503,
    code: "UPLOAD_UNAVAILABLE",
    message: "Photo upload could not be completed. Your registration is saved—retry uploading your photographs without registering again.",
  };
}

// The website's server stops waiting after 5 s (hostedDemoAccess), so answer before that. This covers the
// registration service's 3 s limit for a new database connection plus a normal query.
const availabilityCheckMs = 4000;

export function createPrivateWebsiteAdapterApp(
  config: Omit<PrivateWebsiteAdapterConfig, "host" | "port">,
  fetchImpl: typeof fetch = fetch,
) {
  const app = express();
  app.disable("x-powered-by");
  app.disable("etag");

  let expectedOrigin = config.adapterOrigin;
  const allowedOrigins = new Set(config.allowedOrigins ?? (expectedOrigin ? [expectedOrigin] : []));
  const hosted = config.hosted;
  const photoBytes = config.maxPhotoBytes ?? standardPhotoBytes;
  const cap = photoBytes / (1024 * 1024);
  const submissionError = (status: number, code: unknown) => mapSubmissionError(status, code, cap);
  function equalSecret(actual: string, expected: string) {
    const input = Buffer.from(actual);
    const secret = Buffer.from(expected);
    return input.length === secret.length && timingSafeEqual(input, secret);
  }
  function uploadTicket(deadline: number) {
    const realm = hosted?.demoDeadline === undefined ? "registration" : "isolated client demo";
    const signature = createHmac("sha256", hosted!.token).update(`RIO ${realm} upload:${deadline}`).digest("base64url");
    return `${deadline}.${signature}`;
  }
  const demoDeadline = hosted?.demoDeadline;
  const codeSecret = createHmac("sha256", hosted?.returningKey ?? config.operatorToken)
     .update(hosted?.official ? "RIO official participant returning proof" : demoDeadline === undefined ? "RIO fictional participant returning proof" : "RIO isolated client demo returning proof").digest();
  async function currentDemoDeadline() {
    if (hosted?.official) {
      try {
        const response = await fetchImpl(`${config.upstreamBaseUrl}/api/official-profile`, {
          headers:{ Authorization:`Bearer ${config.operatorToken}` },redirect:"error",signal:AbortSignal.timeout(availabilityCheckMs),
        });
        return response.ok && (await readJsonSafe(response))?.official === true ? Infinity : undefined;
      } catch { return undefined; }
    }
    if (demoDeadline === undefined) return Infinity;
    if (!config.clientWorkflow && Date.now() >= demoDeadline) return demoDeadline;
    try {
      const response = await fetchImpl(`${config.upstreamBaseUrl}/api/client-demo`, {
        headers: { Authorization: `Bearer ${config.operatorToken}` },
        redirect: "error", signal: AbortSignal.timeout(availabilityCheckMs),
      });
      const state = await readJsonSafe(response);
      if (response.ok && state && Number.isSafeInteger(state.expiresAt) &&
          (state.clientWorkflow === true) === (config.clientWorkflow === true) &&
          (state.expiresAt === demoDeadline || config.clientWorkflow && state.dynamicSchedule === true)) return state.expiresAt as number;
    } catch {
      return undefined;
    }
  }
  function codeFor(publicId: string, phone: string) {
    const proof = createHmac("sha256", codeSecret).update(publicId + ":" + phone).digest("base64url");
    return `${publicId}.${proof}`;
  }
  async function returningRequest(operation: "request" | "verify", body: object) {
    return fetchImpl(`${config.upstreamBaseUrl}/api/returning-codes/${operation}`, {
      method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${config.operatorToken}` },
      body: JSON.stringify(body), signal: AbortSignal.timeout(5000), redirect: "error",
    });
  }
  async function authorizedReference(input: unknown, phone: string) {
    if (typeof input !== "string" || input.length > 84) return undefined;
    const [reference, proof, extra] = input.split(".");
    if (extra !== undefined || !isParticipantId(reference) || !/^[a-zA-Z0-9_-]{43}$/.test(proof ?? "")) return undefined;
    const legacy = equalSecret(input, codeFor(reference, phone));
    if (!hosted?.recovery) return legacy ? reference : undefined;
    const response = await returningRequest("verify", { code: input, publicId: reference, whatsapp: phone, legacy });
    if (response.status !== 204 && response.status !== 401) throw new AdapterError(503, "RECOVERY_UNAVAILABLE", "Could not verify your returning code.");
    return response.status === 204 ? reference : undefined;
  }
  const lookupAttempts = new Map<string, { windowStart: number; count: number }>();
  function consumeRateLimit(key: string, maxRequests: number, now: number): number | undefined {
    const current = lookupAttempts.get(key);
    if (!current || now - current.windowStart >= 60_000) {
      if (lookupAttempts.size > 4000) lookupAttempts.clear();
      lookupAttempts.set(key, { windowStart: now, count: 1 });
      return undefined;
    }
    if (++current.count > maxRequests) {
      return Math.max(1, Math.ceil((60_000 - (now - current.windowStart)) / 1000));
    }
    return undefined;
  }
  function enforceLookupRateLimit(request: express.Request, response: express.Response, identifier?: string | null): boolean {
    const now = Date.now();
    const targetKey = identifier ? `id:${identifier}` : `socket:${request.ip || "unknown"}`;
    const targetLimit = identifier ? 15 : 30;
    const retryAfter = consumeRateLimit(targetKey, targetLimit, now) ?? consumeRateLimit("__global__", 300, now);
    if (retryAfter !== undefined) {
      response.set("Retry-After", String(retryAfter));
      response.status(429).json({ code: "RATE_LIMITED", message: "Too many attempts. Please wait a minute and try again." });
      return false;
    }
    return true;
  }
  const requireParticipant = "Check your Registration ID and registered mobile number.";
  const mobileInputMessage = config.indianMobiles
    ? "Enter a valid 10-digit Indian mobile number, with or without +91."
    : "Use a fictional test mobile number in the +1 202 555 0100–0199 range.";
  const normalizeMobile = (value: unknown) => normalizePrivateDemoMobile(value, config.indianMobiles === true);
  async function memberStatus(phone: string, reference?: string, profile?: unknown, competitionId?: unknown, roundId?: unknown) {
    return fetchImpl(`${config.upstreamBaseUrl}/api/private-photo-submissions/member-status`, {
      method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${config.operatorToken}`, Origin: config.upstreamOrigin },
      body: JSON.stringify({ whatsapp: phone, publicId: reference,
        ...(config.clientWorkflow && reference ? { profile,competitionId,roundId } : {}) }),
      redirect: "error", signal: AbortSignal.timeout(8_000),
    });
  }
  function expectedRequestOrigin(request: Request) {
    if (expectedOrigin) return expectedOrigin;
    const hostHeader = request.get("Host");
    return hostHeader ? `http://${hostHeader}` : undefined;
  }

  const requireSameOrigin: RequestHandler = async (request, response, next) => {
    response.set("Cache-Control", "no-store");
    response.set("X-Content-Type-Options", "nosniff");
    if (hosted && !equalSecret(request.get("Authorization") ?? "", `Bearer ${hosted.token}`)) {
      response.locals.failure = "UPDATES_GATEWAY_TOKEN_REJECTED";
      response.status(401).json({ code: "TEST_ACCESS_REQUIRED" });
      return;
    }
    if (request.method === "POST" && ((request.get("X-RIO-Client-Demo") === "true") !== (demoDeadline !== undefined))) {
      response.locals.failure = "UPDATES_PROFILE_MISMATCH";
      response.status(503).json({ code: "DEMO_UNAVAILABLE" });
      return;
    }
    const fetchSite = request.get("Sec-Fetch-Site");
    if (fetchSite && fetchSite !== "same-origin") {
      response.locals.failure = "UPDATES_ORIGIN_REJECTED";
      response.status(403).json({ code: "ORIGIN_NOT_ALLOWED", message: "Only same-origin requests are allowed." });
      return;
    }
    if (request.method !== "GET" && request.method !== "HEAD") {
      const requestOrigin = request.get("Origin");
      if (config.allowedOrigins) {
        if (!requestOrigin || !allowedOrigins.has(requestOrigin)) {
          response.locals.failure = "UPDATES_ORIGIN_REJECTED";
          response.status(403).json({ code: "ORIGIN_NOT_ALLOWED", message: "Only same-origin requests are allowed." });
          return;
        }
      } else {
        const origin = expectedRequestOrigin(request);
        if (!origin || requestOrigin !== origin) {
          response.locals.failure = "UPDATES_ORIGIN_REJECTED";
          response.status(403).json({ code: "ORIGIN_NOT_ALLOWED", message: "Only same-origin requests are allowed." });
          return;
        }
      }
    }
    const deadline = await currentDemoDeadline();
    if (deadline === undefined) {
      response.locals.failure = "UPDATES_PROFILE_CHECK_FAILED";
      response.status(503).json({ code: "DEMO_UNAVAILABLE" });
      return;
    }
    if (Date.now() >= deadline) {
      response.locals.failure = "UPDATES_ACCESS_ENDED";
      response.status(403).json({ code: "DEMO_ENDED", demoDeadline:deadline });
      return;
    }
    response.locals.demoDeadline = deadline;
    next();
  };

  const uploadPath = "/api/private-test/submissions";
  const allowHostedUpload: RequestHandler = async (request, response, next) => {
    if (!hosted) return requireSameOrigin(request, response, next);
    response.vary("Origin").set("Cache-Control", "no-store");
    const requestOrigin = request.get("Origin");
    if (!requestOrigin || !allowedOrigins.has(requestOrigin)) {
      response.status(403).json({ code: "ORIGIN_NOT_ALLOWED" });
      return;
    }
    response.set("Access-Control-Allow-Origin", requestOrigin);
    response.set("Access-Control-Expose-Headers", "Retry-After");
    if (request.method === "OPTIONS") {
      response.set("Access-Control-Allow-Methods", "POST");
      response.set("Access-Control-Allow-Headers", "Content-Type, Idempotency-Key, X-RIO-Participant-Code, X-RIO-Participant-Id, X-RIO-Participant-Mobile, X-RIO-Demo-Ticket, X-RIO-Competition, X-RIO-Round");
      response.status(204).end();
      return;
    }
    const ticket = request.get("X-RIO-Demo-Ticket") ?? "";
    const match = /^(\d{13})\.[A-Za-z0-9_-]{43}$/.exec(ticket);
    const deadline = Number(match?.[1]);
    const now = Date.now();
    if (!match || deadline <= now || deadline > now + 300_000 || !equalSecret(ticket, uploadTicket(deadline))) {
      response.status(401).json({ code: "TEST_ACCESS_REQUIRED", message: "Demo access expired. Try again." });
      return;
    }
    const authorizedUntil = await currentDemoDeadline();
    if (authorizedUntil === undefined || Date.now() >= authorizedUntil || deadline > authorizedUntil) {
      response.status(503).json({ code: "DEMO_UNAVAILABLE" });
      return;
    }
    next();
  };
  // The server-wide limit suits slow photo uploads. Every other request keeps the shorter limit.
  app.use((request, response, next) => {
    if (request.path !== uploadPath) {
      const timer = setTimeout(() => { if (!request.complete) request.destroy(); }, requestReceiveMs);
      response.once("close", () => clearTimeout(timer));
    }
    next();
  });
  if (hosted) app.options(uploadPath, allowHostedUpload);

  app.use((_request, response, next) => {
    response.set("X-Content-Type-Options", "nosniff");
    response.set("Referrer-Policy", "no-referrer");
    response.set("X-Frame-Options", "DENY");
    next();
  });

  app.get("/api/event/winners", async (request, response) => {
    response.set("Cache-Control", "no-store");
    if (!config.adminBaseUrl) {
      response.status(503).json({ code: "EVENT_WINNERS_UNAVAILABLE" });
      return;
    }
    const suffix = request.query.workflow === "1" ? "?workflow=1" : "";
    try {
      const upstream = await fetchImpl(`${config.adminBaseUrl}/api/event/winners${suffix}`, {
        method: "GET",
        redirect: "error",
        signal: AbortSignal.timeout(5000),
      });
      if (!upstream.ok) {
        response.status(503).json({ code: "EVENT_WINNERS_UNAVAILABLE" });
        return;
      }
      const payload = await upstream.json();
      const profile = upstream.headers.get("x-rio-profile");
      if (profile) response.set("X-RIO-Profile", profile);
      response.status(200).json(payload);
    } catch {
      response.status(503).json({ code: "EVENT_WINNERS_UNAVAILABLE" });
    }
  });
  app.all("/api/event/winners", (_request, response) => {
    response.set("Cache-Control", "no-store").set("Allow", "GET").status(405).json({ code: "METHOD_NOT_ALLOWED" });
  });

  app.get("/api/private-test/status", requireSameOrigin, (_request, response) => {
    const deadline = response.locals.demoDeadline as number;
    const advertisePhotoLimit = hosted ? photoBytes > standardPhotoBytes : config.participantWorkflow;
    response.json({ enabled: true, ...(advertisePhotoLimit ? { maxPhotoBytes: photoBytes } : {}), ...(config.clientWorkflow ? { clientWorkflow: true } : {}), ...(config.participantWorkflow ? { participantWorkflow: true } : {}),
      ...(config.indianMobiles ? { indianMobiles: true } : {}),
      ...(hosted ? { uploadOrigin: hosted.gatewayOrigin, uploadTicket: uploadTicket(Math.min(Date.now() + 300_000, deadline)) } : {}),
      ...(hosted?.official ? { official:true } : demoDeadline !== undefined ? { demoDeadline:deadline } : {}), ...(hosted?.recovery ? { recoveryEnabled: true } : {}) });
  });

  if (hosted?.recovery) app.post("/api/private-test/recovery", requireSameOrigin,
    express.json({ limit: "1kb", inflate: false }), async (request, response) => {
      const result = await returningRequest("request", request.body ?? {});
      return response.sendStatus([202, 429].includes(result.status) ? result.status : 503);
    });

  if (config.participantWorkflow) app.post("/api/private-test/member-status", requireSameOrigin,
    express.json({ limit: "4kb", inflate: false }), async (request, response) => {
      const phone = normalizeMobile(request.body?.whatsapp);
      if (!enforceLookupRateLimit(request, response, phone)) return;
      if (!phone) {
        return response.status(422).json({ code: "INVALID_PARTICIPANT_INPUT", message: mobileInputMessage });
      }
      const code: unknown = request.body?.returningCode;
      const suppliedId: unknown = request.body?.registrationId;
      const normalizedSuppliedId = typeof suppliedId === "string" ? suppliedId.trim().toUpperCase() : undefined;
      let reference: string | undefined;
      let authenticatedByCode = false;
      if (code !== undefined) {
        const authenticated = await authorizedReference(code, phone);
        reference = suppliedId === undefined || authenticated === normalizedSuppliedId ? authenticated : undefined;
        authenticatedByCode = Boolean(reference);
      } else if (suppliedId !== undefined) {
        reference = normalizedSuppliedId && isParticipantId(normalizedSuppliedId) ? normalizedSuppliedId : undefined;
      }
      if ((code !== undefined || suppliedId !== undefined) && !reference) {
        return response.status(401).json({ code: "PARTICIPANT_AUTH_REQUIRED", message: requireParticipant });
      }
      try {
        if (request.body?.profile !== undefined && (!config.clientWorkflow || !authenticatedByCode)) return response.sendStatus(401);
        const upstream = await memberStatus(phone, reference, request.body?.profile,request.body?.competitionId,request.body?.roundId);
        const payload = await readJsonSafe(upstream);
        if (upstream.ok && payload) return response.json(payload);
        if (upstream.status === 409 || upstream.status === 403) return response.status(upstream.status).json(submissionError(upstream.status, payload?.code));
        if (upstream.status === 401) return response.status(401).json({ code: "PARTICIPANT_AUTH_REQUIRED", message: requireParticipant });
        if (upstream.status === 422 && payload?.code === "PROFILE_REQUIRED") return response.status(422).json(payload);
      } catch { /* The upstream may be stopped while the private site is open. */ }
      return response.status(503).json({ code: "REGISTRATION_UNAVAILABLE", message: "Could not check the current competition week. Try again shortly." });
    });

  const updatesPaths = ["/api/private-test/updates", "/api/private-test/certificate"];
  // One line per failed lookup. Codes and statuses only: never the Registration ID, mobile number or address.
  const logUpdatesFailure: RequestHandler = (_request, response, next) => {
    response.once("finish", () => {
      if (response.statusCode < 400) return;
      console.warn(`RIO participant updates gateway failed: code=${response.locals.failure ?? "UPDATES_REQUEST_REJECTED"} status=${response.statusCode}`);
    });
    next();
  };
  if (config.participantWorkflow) app.post(updatesPaths, logUpdatesFailure, requireSameOrigin,
    express.json({ limit: "1kb", inflate: false }), async (request, response) => {
      const phone = normalizeMobile(request.body?.whatsapp);
      response.locals.failure = "UPDATES_RATE_LIMITED";
      if (!enforceLookupRateLimit(request, response, phone)) return;
      response.locals.failure = "UPDATES_INPUT_INVALID";
      const code: unknown = request.body?.returningCode;
      const suppliedId: unknown = request.body?.registrationId;
      const normalizedSuppliedId = typeof suppliedId === "string" ? suppliedId.trim().toUpperCase() : undefined;
      const reference = phone && (code !== undefined
        ? await authorizedReference(code, phone)
        : normalizedSuppliedId && isParticipantId(normalizedSuppliedId) ? normalizedSuppliedId : undefined);
      if (!phone || !reference) return response.sendStatus(401);
      const operation = request.path.endsWith("/certificate") ? "certificate" : "updates";
      const competitionId: unknown = request.body?.competitionId;
      if (competitionId !== undefined && (!config.clientWorkflow || operation !== "certificate" ||
          typeof competitionId !== "string" || !uuidV4Pattern.test(competitionId))) return response.sendStatus(404);
      response.locals.failure = undefined;
      try {
        const upstream = await fetchImpl(`${config.upstreamBaseUrl}/api/private-results/${operation}`, {
          method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${config.operatorToken}`, Origin: config.upstreamOrigin },
          body: JSON.stringify({ whatsapp: phone, publicId: reference, week: request.body?.week, competitionId }),
          redirect: "error", signal: AbortSignal.timeout(8000),
        });
        if (!upstream.ok) {
          const code = (await readJsonSafe(upstream))?.code;
          // A rejected service token is our fault, so it must not tell participants to check their details.
          const serviceRejected = upstream.status === 401 && code === "UNAUTHORIZED";
          response.locals.failure = serviceRejected ? "UPDATES_SERVICE_AUTH_FAILED"
            : upstream.status === 401 ? "UPDATES_NOT_MATCHED"
            : code === "PARTICIPANT_UPDATES_DISABLED" ? "UPDATES_DISABLED"
            : upstream.status === 404 ? operation === "certificate" ? "CERTIFICATE_UNAVAILABLE" : "UPDATES_ROUTE_MISSING"
            : "UPDATES_SERVICE_FAILED";
          return response.sendStatus(!serviceRejected && [401, 404].includes(upstream.status) ? upstream.status : 503);
        }
        response.locals.failure = "UPDATES_RESPONSE_INVALID";
        if (operation === "certificate") {
          const disposition = upstream.headers.get("content-disposition") ?? "";
          const file = /^attachment; filename=("?)(RIO-(?:DEMO-)?(2026|[0-9a-f-]{36})-(W[1-3]|FINAL)-P(?:[1-9]|1[0-9]|20)-RIO\d{3,19}\.pdf)\1$/i.exec(disposition);
          if (!file || (typeof competitionId === "string" ? file[3] !== competitionId.toLowerCase() || file[4] !== "FINAL"
            : file[3] !== "2026")) return response.sendStatus(503);
          return response.type("application/pdf").set("Content-Disposition", `attachment; filename="${file[2]}"`)
            .send(Buffer.from(await upstream.arrayBuffer()));
        }
        const updates = await readJsonSafe(upstream);
        return updates ? response.json(updates) : response.sendStatus(503);
      } catch (error) {
        response.locals.failure = error instanceof Error && error.name === "TimeoutError" ? "UPDATES_SERVICE_TIMEOUT" : "UPDATES_SERVICE_UNREACHABLE";
        return response.sendStatus(503);
      }
    });

  app.post(
    "/api/private-test/registrations",
    requireSameOrigin,
    (request, response, next) => {
      if (!request.is("application/json")) {
        response.status(415).json({ code: "JSON_REQUIRED", message: "Send the registration details as JSON." });
        return;
      }
      next();
    },
    express.json({ limit: "8kb", inflate: false }),
    async (request, response) => {
      const body: unknown = request.body;
      if (!body || typeof body !== "object" || Array.isArray(body) ||
          Object.keys(body).some((key) => !registrationAllowedFields.has(key) &&
            !(config.clientWorkflow && (key === "competitionId" || key === "roundId")))) {
        response.status(400).json({ code: "INVALID_REQUEST", message: "The registration request is invalid." });
        return;
      }
      const { competitionId,roundId,...registration } = body as Record<string,unknown>;
      if ((competitionId !== undefined || roundId !== undefined) &&
          (typeof competitionId !== "string" || typeof roundId !== "string" || !uuidV4Pattern.test(competitionId) || !uuidV4Pattern.test(roundId))) {
        return response.status(400).json({ code:"INVALID_REQUEST",message:"The competition registration context is invalid." });
      }

      const normalizedPhone = config.participantWorkflow ? normalizeMobile((body as Record<string, unknown>).whatsapp) : null;
      if (config.indianMobiles && !normalizedPhone) {
        return response.status(422).json({ code: "INVALID_FIELDS", message: mobileInputMessage, fields: { whatsapp: mobileInputMessage } });
      }
      let upstream: Response;
      try {
        // The official writer rechecks an explicitly scoped round inside the registration transaction.
        if (normalizedPhone && !(hosted?.official && competitionId && roundId)) {
          const status = await memberStatus(normalizedPhone);
          if (!status.ok) {
            const failure = await readJsonSafe(status);
            const mapped = submissionError(status.status, failure?.code);
            return response.status(mapped.status).json(mapped);
          }
        }
        upstream = await fetchImpl(`${config.upstreamBaseUrl}/api/registrations`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${config.operatorToken}`,
            Origin: config.upstreamOrigin,
            ...(typeof competitionId === "string" && typeof roundId === "string" ? { "X-RIO-Competition":competitionId,"X-RIO-Round":roundId } : {}),
          },
          body: JSON.stringify(registration),
          redirect: "error", signal: AbortSignal.timeout(10_000),
        });
      } catch {
        response.status(503).json({
          code: "REGISTRATION_UNAVAILABLE",
          message: "Could not reach the private backend. Verify the backend or tunnel is running and try again.",
        });
        return;
      }

      const payload = await readJsonSafe(upstream);
      if (upstream.status === 201 && isParticipantId(payload?.publicId)) {
        response.status(201).json({ publicId: payload.publicId,
          ...(normalizedPhone ? { returningCode: codeFor(payload.publicId, normalizedPhone) } : {}) });
        return;
      }
      if (upstream.status === 422) {
        if (payload?.code === "SYNTHETIC_FIXTURE_REQUIRED") {
          response.status(422).json({
            code: "SYNTHETIC_FIXTURE_REQUIRED",
            message: mobileInputMessage,
          });
          return;
        }
        response.status(422).json({
          code: "INVALID_FIELDS",
          message: typeof payload?.message === "string" ? payload.message : "Check your registration details.",
          ...(payload?.fields && typeof payload.fields === "object" && !Array.isArray(payload.fields)
            ? { fields: payload.fields }
            : {}),
        });
        return;
      }
      if (upstream.status === 409) {
        if (payload?.code === "ROUND_CLOSED") return response.status(409).json(submissionError(409,payload.code));
        if (payload?.code === "ALREADY_REGISTERED") {
          response.status(409).json({
            code: "ALREADY_REGISTERED",
            message: config.participantWorkflow
              ? "This WhatsApp number is already registered. If you would like to submit another Kolam entry, click the button below."
              : "This WhatsApp number is already registered. Returning-participant verification is not available yet.",
          });
          return;
        }
        response.status(409).json({
          code: typeof payload?.code === "string" ? payload.code : "REGISTRATION_NOT_COMPLETED",
          message: "Registration could not be completed. Please try again.",
        });
        return;
      }
      if (upstream.status === 429) {
        const retryAfter = upstream.headers.get("Retry-After");
        if (retryAfter) response.set("Retry-After", retryAfter);
        response.status(429).json({
          code: "RATE_LIMITED",
          message: "Too many attempts. Please wait a minute and try again.",
        });
        return;
      }
      if (upstream.status === 401 || upstream.status === 403) {
        response.status(401).json({
          code: "OPERATOR_SESSION_EXPIRED",
          message: "Private operator session is unauthorized or expired. Check the active test window.",
        });
        return;
      }
      if (upstream.status === 400 || upstream.status === 413 || upstream.status === 415) {
        response.status(upstream.status).json({
          code: typeof payload?.code === "string" ? payload.code : "INVALID_REQUEST",
          message: typeof payload?.message === "string" ? payload.message : "The registration request is invalid.",
        });
        return;
      }
      response.status(503).json({
        code: "REGISTRATION_UNAVAILABLE",
        message: "Registration is temporarily unavailable. Please try again.",
      });
    },
  );

  app.post(uploadPath, (request, _response, next) => {
    if (request.query.check !== "person") return next("route");
    next();
  }, allowHostedUpload, (request, response, next) => {
    if (!request.is(["image/jpeg", "image/png"])) return response.sendStatus(415);
    next();
  }, boundedPhotoUpload(photoBytes, async (request, response) => {
    if (!Buffer.isBuffer(request.body)) return response.sendStatus(422);
    const upstream = await fetchImpl(`${config.upstreamBaseUrl}/api/private-photo-submissions/check-person`, {
      method: "POST", headers: { "Content-Type": request.get("Content-Type")!,
        Authorization: `Bearer ${config.operatorToken}`, Origin: config.upstreamOrigin },
      body: new Uint8Array(request.body), redirect: "error", signal: AbortSignal.timeout(25_000),
    }).catch(() => undefined);
    if (upstream?.status === 204) return response.sendStatus(204);
    const result = submissionError(upstream?.status ?? 503, (await readJsonSafe(upstream ?? new Response()))?.code ?? "PERSON_CHECK_UNAVAILABLE");
    return response.status(result.status).json(result);
  }, ["image/jpeg", "image/png"], { capacity: 10, timeoutMs: 10_000, maxBytes: Math.max(60 * megabyte, photoBytes), idleMs: uploadIdleMs }));

  app.post(
    uploadPath,
    allowHostedUpload,
    async (request, response, next) => {
      if (!uuidV4Pattern.test(request.get("Idempotency-Key") ?? "")) {
        response.status(400).json({ code: "UPLOAD_KEY_REQUIRED", message: "Missing or invalid upload retry key." });
        return;
      }
      if (!request.is("multipart/form-data")) {
        response.status(415).json({ code: "MULTIPART_REQUIRED", message: "Send the two photographs as multipart form data." });
        return;
      }
      if (config.participantWorkflow) {
        const phone = normalizeMobile(request.get("X-RIO-Participant-Mobile"));
        const participantCode = request.get("X-RIO-Participant-Code");
        if (!participantCode && !enforceLookupRateLimit(request, response, phone)) return;
        const participantIdHeader = request.get("X-RIO-Participant-Id")?.trim().toUpperCase();
        try {
          let reference: string | undefined;
          let verifiedByLookup = false;
          if (participantCode) {
            reference = phone ? await authorizedReference(participantCode, phone) : undefined;
          } else if (phone && participantIdHeader && isParticipantId(participantIdHeader)) {
            const status = await memberStatus(phone, participantIdHeader).catch(() => null);
            const member = status && await readJsonSafe(status);
            if (!status) {
              response.status(503).json(submissionError(503, "UPLOAD_UNAVAILABLE"));
              return;
            }
            if (status.status === 409 || status.status === 403) {
              const failure = submissionError(status.status, member?.code);
              response.status(failure.status).json(failure);
              return;
            }
            if (status.ok && member?.registered && typeof member.publicId === "string") {
              reference = member.publicId;
              verifiedByLookup = true;
            }
          }
          if (!phone || !reference) {
            response.status(401).json({ code: "PARTICIPANT_AUTH_REQUIRED", message: requireParticipant });
            return;
          }
          response.locals.photoParticipant = { phone, reference, verifiedByLookup };
        } catch {
          response.status(503).json(submissionError(503, "UPLOAD_UNAVAILABLE"));
          return;
        }
      }
      next();
    },
    boundedPhotoUpload(multipartPhotoLimit(photoBytes), async (request, response) => {
      if (!Buffer.isBuffer(request.body)) {
        response.status(400).json({ code: "TWO_PHOTOS_REQUIRED", message: "Upload both required photographs." });
        return;
      }
      const idempotencyKey = request.get("Idempotency-Key")!;
      const parsed = await parseMultipartSubmission(request.body, request.get("Content-Type") ?? "", photoBytes);
      if (config.participantWorkflow) {
        const { phone, reference } = response.locals.photoParticipant as { phone: string; reference: string };
        if (reference !== parsed.publicId) {
          if (!legacyParticipantId.test(reference)) {
            return response.status(401).json({ code: "PARTICIPANT_AUTH_REQUIRED", message: requireParticipant });
          }
          const status = await memberStatus(phone, reference).catch(() => null);
          const member = status && await readJsonSafe(status);
          if (!status?.ok && status?.status !== 401) {
            const failure = submissionError(status?.status === 409 ? 409 : 503, member?.code);
            return response.status(failure.status).json(failure);
          }
          if (!status?.ok || member?.publicId !== parsed.publicId) {
            return response.status(401).json({ code: "PARTICIPANT_AUTH_REQUIRED", message: requireParticipant });
          }
        }
      }

      let grantResponse: Response;
      try {
        grantResponse = await fetchImpl(`${config.upstreamBaseUrl}/api/private-photo-submissions/grants`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${config.operatorToken}`,
            Origin: config.upstreamOrigin,
          },
          body: JSON.stringify({ publicId: parsed.publicId,competitionId:request.get("X-RIO-Competition"),roundId:request.get("X-RIO-Round") }),
          redirect: "error", signal: AbortSignal.timeout(8_000),
        });
      } catch {
        response.status(503).json(submissionError(503, "UPLOAD_UNAVAILABLE"));
        return;
      }

      const grantPayload = await readJsonSafe(grantResponse);
      const uploadGrant = typeof grantPayload?.uploadGrant === "string" ? grantPayload.uploadGrant : undefined;
      if (grantResponse.status !== 200 || !uploadGrant) {
        const mapped = submissionError(grantResponse.status, grantPayload?.code);
        response.status(mapped.status).json({ code: mapped.code, message: mapped.message });
        return;
      }

      const upstreamForm = new FormData();
      upstreamForm.append("kolam", new Blob([new Uint8Array(parsed.kolam.body)], { type: parsed.kolam.mimeType }), parsed.kolam.filename);
      upstreamForm.append(
        "verification",
        new Blob([new Uint8Array(parsed.verification.body)], { type: parsed.verification.mimeType }),
        parsed.verification.filename,
      );

      const forward = () => fetchImpl(`${config.upstreamBaseUrl}/api/private-photo-submissions`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${config.operatorToken}`,
          Origin: config.upstreamOrigin,
          "X-RIO-Upload-Grant": uploadGrant,
          "Idempotency-Key": idempotencyKey,
        },
        body: upstreamForm,
        redirect: "error", signal: AbortSignal.timeout(50_000),
      });
      let uploadResponse: Response;
      try {
        uploadResponse = await forward();
        // Retry a briefly busy service here, so the phone does not have to send both photos again.
        for (let retry = 0; retry < 3 && uploadResponse.status === 429 && !response.destroyed; retry++) {
          await uploadResponse.body?.cancel();
          await new Promise((resolve) => setTimeout(resolve, 1000));
          uploadResponse = await forward();
        }
      } catch {
        response.status(503).json(submissionError(503, "UPLOAD_UNAVAILABLE"));
        return;
      }

      const uploadPayload = await readJsonSafe(uploadResponse);
      if ((uploadResponse.status === 201 || uploadResponse.status === 200) &&
          typeof uploadPayload?.publicId === "string" && uploadPayload.publicId.startsWith("RIO-")) {
        response.status(uploadResponse.status).json({
          publicId: uploadPayload.publicId,
          ...(typeof uploadPayload.submissionId === "string" ? { submissionId: uploadPayload.submissionId } : {}),
          participantPublicId: parsed.publicId,
          ...(config.participantWorkflow ? { week: uploadPayload.week, remaining: uploadPayload.remaining } : {}),
        });
        return;
      }
      const mapped = submissionError(uploadResponse.status, uploadPayload?.code);
      if (mapped.status === 429) response.set("Retry-After", "2");
      response.status(mapped.status).json({ code: mapped.code, message: mapped.message });
    }, "multipart/form-data", { capacity: 18, timeoutMs: 45_000, maxBytes: 160 * megabyte, idleMs: uploadIdleMs }),
  );

  const handleApiError: ErrorRequestHandler = (error, request, response, next) => {
    if (!request.path.startsWith("/api/")) {
      next(error);
      return;
    }
    response.set("Cache-Control", "no-store");
    if (error instanceof AdapterError) {
      response.status(error.status).json({ code: error.code, message: error.message });
      return;
    }
    const status = typeof (error as { status?: unknown }).status === "number"
      ? (error as { status: number }).status
      : 400;
    if (status === 413) {
      response.status(413).json({
        code: "PHOTO_TOO_LARGE",
        message: `The request is too large. Each photograph must be ${cap} MB or smaller.`,
      });
      return;
    }
    if (status === 415) {
      response.status(415).json({ code: "INVALID_REQUEST", message: "Unsupported content type." });
      return;
    }
    response.status(400).json({ code: "INVALID_REQUEST", message: "The request is invalid." });
  };
  app.use(handleApiError);

  app.use("/api", (_request, response) => {
    response.set("Cache-Control", "no-store").status(404).json({ code: "NOT_FOUND" });
  });

  if (!hosted) app.use(express.static(config.staticDir, { index: "index.html", dotfiles: "deny", extensions: false }));
  app.use((_request, response) => {
    response.status(404).send("Not found");
  });

  return {
    app,
    setListeningPort(port: number) {
      expectedOrigin = `http://127.0.0.1:${port}`;
    },
  };
}

export function applyGatewayTimeouts(server: Server) {
  server.requestTimeout = uploadReceiveMs;
}

function start() {
  const config = resolvePrivateWebsiteAdapterConfiguration();
  const { app } = createPrivateWebsiteAdapterApp(config);
  const server = app.listen(config.port, config.host, () => {
    console.log(`RIO private website adapter listening at http://${config.host}:${config.port}`);
  });
  applyGatewayTimeouts(server);
  server.on("error", () => {
    console.error("RIO private website adapter could not listen.");
    process.exitCode = 1;
  });
  const shutdown = () => {
    server.close();
  };
  process.once("SIGINT", shutdown);
  process.once("SIGTERM", shutdown);
}

if (import.meta.main) {
  try {
    start();
  } catch (error) {
    console.error(error instanceof Error ? error.message : "RIO private website adapter configuration is invalid.");
    process.exitCode = 1;
  }
}
