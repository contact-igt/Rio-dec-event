import { readFileSync, statSync } from "node:fs";
import { isAbsolute, join, resolve } from "node:path";
import Busboy from "busboy";
import express, { type ErrorRequestHandler, type Request, type RequestHandler } from "express";

const loopbackHosts = new Set(["127.0.0.1", "localhost", "[::1]"]);
const reservedPorts = new Set([4000, 4001, 4401]);
const defaultPort = 4300;
const defaultUpstreamBaseUrl = "http://127.0.0.1:4401";
const maximumPhotoBytes = 5 * 1024 * 1024;
const maximumMultipartBytes = 11 * 1024 * 1024;

const uuidV4Pattern = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const participantIdPattern = /^RIO-[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const registrationAllowedFields = new Set([
  "fullName", "relation", "age", "whatsapp", "email", "locality", "address", "accepted", "eligible",
]);

class AdapterError extends Error {
  constructor(readonly status: number, readonly code: string, message: string) {
    super(message);
  }
}

export type PrivateWebsiteAdapterConfig = {
  host: "127.0.0.1";
  port: number;
  adapterOrigin?: string;
  upstreamBaseUrl: string;
  upstreamOrigin: string;
  operatorToken: string;
  staticDir: string;
};

type ParsedSubmissionForm = {
  publicId: string;
  kolam: { body: Buffer; mimeType: "image/jpeg" | "image/png"; filename: string };
  verification: { body: Buffer; mimeType: "image/jpeg" | "image/png"; filename: string };
};

function parseLoopbackHttpOrigin(raw: string | undefined, label: string) {
  let url: URL;
  try {
    url = new URL(raw ?? "");
  } catch {
    throw new Error(`Invalid ${label}`);
  }
  if (url.protocol !== "http:" || !loopbackHosts.has(url.hostname) ||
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
  const rawPort = environment.RIO_PRIVATE_ADAPTER_PORT?.trim() || environment.PORT?.trim() || String(defaultPort);
  const port = Number(rawPort);
  if (!Number.isInteger(port) || port < 1 || port > 65535 || reservedPorts.has(port)) {
    throw new Error("Invalid private website adapter port");
  }
  const upstreamBaseUrl = parseLoopbackHttpOrigin(
    environment.RIO_PRIVATE_API_BASE_URL?.trim() || defaultUpstreamBaseUrl,
    "upstream base URL",
  );
  const upstreamOrigin = parseLoopbackHttpOrigin(
    environment.RIO_PRIVATE_API_ORIGIN?.trim() || defaultUpstreamBaseUrl,
    "upstream origin",
  );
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
  if (!hasIndex) throw new Error("Static export directory is missing index.html");

  return {
    host: "127.0.0.1",
    port,
    adapterOrigin: `http://127.0.0.1:${port}`,
    upstreamBaseUrl,
    upstreamOrigin,
    operatorToken,
    staticDir,
  };
}

function parseMultipartSubmission(body: Buffer, contentType: string): Promise<ParsedSubmissionForm> {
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
          rejectOnce(413, "PHOTO_TOO_LARGE", "Each photograph must be 5 MB or smaller.");
        });
        file.on("data", (chunk: Buffer) => {
          size += chunk.length;
          if (size <= maximumPhotoBytes) chunks.push(chunk);
        });
        file.on("end", () => {
          if (settled) return;
          if (size === 0 || size > maximumPhotoBytes) {
            rejectOnce(413, "PHOTO_TOO_LARGE", "Each photograph must be non-empty and 5 MB or smaller.");
            return;
          }
          const photo = {
            body: Buffer.concat(chunks),
            mimeType,
            filename: name === "kolam" ? "kolam" : "verification",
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
        if (!publicId || !participantIdPattern.test(publicId)) {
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

function mapSubmissionError(status: number, code: unknown): { status: number; code: string; message: string } {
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
      message: "Each photograph must be 5 MB or smaller, and both together under 11 MB.",
    };
  }
  if (status === 415 || code === "PHOTO_TYPE_UNSUPPORTED") {
    return {
      status: 415,
      code: "PHOTO_TYPE_UNSUPPORTED",
      message: "Only valid JPEG or PNG photographs are accepted.",
    };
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

export function createPrivateWebsiteAdapterApp(
  config: Omit<PrivateWebsiteAdapterConfig, "host" | "port">,
  fetchImpl: typeof fetch = fetch,
) {
  const app = express();
  app.disable("x-powered-by");
  app.disable("etag");

  let expectedOrigin = config.adapterOrigin;
  function expectedRequestOrigin(request: Request) {
    if (expectedOrigin) return expectedOrigin;
    const hostHeader = request.get("Host");
    return hostHeader ? `http://${hostHeader}` : undefined;
  }

  const requireSameOrigin: RequestHandler = (request, response, next) => {
    response.set("Cache-Control", "no-store");
    response.set("X-Content-Type-Options", "nosniff");
    const fetchSite = request.get("Sec-Fetch-Site");
    if (fetchSite && fetchSite !== "same-origin") {
      response.status(403).json({ code: "ORIGIN_NOT_ALLOWED", message: "Only same-origin requests are allowed." });
      return;
    }
    if (request.method !== "GET" && request.method !== "HEAD") {
      const origin = expectedRequestOrigin(request);
      if (!origin || request.get("Origin") !== origin) {
        response.status(403).json({ code: "ORIGIN_NOT_ALLOWED", message: "Only same-origin requests are allowed." });
        return;
      }
    }
    next();
  };

  app.use((_request, response, next) => {
    response.set("X-Content-Type-Options", "nosniff");
    response.set("Referrer-Policy", "no-referrer");
    response.set("X-Frame-Options", "DENY");
    next();
  });

  app.get("/api/private-test/status", requireSameOrigin, (_request, response) => {
    response.json({ enabled: true });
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
          Object.keys(body).some((key) => !registrationAllowedFields.has(key))) {
        response.status(400).json({ code: "INVALID_REQUEST", message: "The registration request is invalid." });
        return;
      }

      let upstream: Response;
      try {
        upstream = await fetchImpl(`${config.upstreamBaseUrl}/api/registrations`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${config.operatorToken}`,
            Origin: config.upstreamOrigin,
          },
          body: JSON.stringify(body),
          signal: AbortSignal.timeout(10_000),
        });
      } catch {
        response.status(503).json({
          code: "REGISTRATION_UNAVAILABLE",
          message: "Could not reach the private backend. Verify the backend or tunnel is running and try again.",
        });
        return;
      }

      const payload = await readJsonSafe(upstream);
      if (upstream.status === 201 && typeof payload?.publicId === "string" && participantIdPattern.test(payload.publicId)) {
        response.status(201).json({ publicId: payload.publicId });
        return;
      }
      if (upstream.status === 422) {
        if (payload?.code === "SYNTHETIC_FIXTURE_REQUIRED") {
          response.status(422).json({
            code: "SYNTHETIC_FIXTURE_REQUIRED",
            message: "Use an approved synthetic WhatsApp number in the +12025550100–+12025550199 range for this protected test.",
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
        response.status(409).json({
          code: "ALREADY_REGISTERED",
          message: "This WhatsApp number is already registered. Returning-participant verification is not available yet.",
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

  app.post(
    "/api/private-test/submissions",
    requireSameOrigin,
    (request, response, next) => {
      if (!uuidV4Pattern.test(request.get("Idempotency-Key") ?? "")) {
        response.status(400).json({ code: "UPLOAD_KEY_REQUIRED", message: "Missing or invalid upload retry key." });
        return;
      }
      if (!request.is("multipart/form-data")) {
        response.status(415).json({ code: "MULTIPART_REQUIRED", message: "Send the two photographs as multipart form data." });
        return;
      }
      next();
    },
    express.raw({ type: "multipart/form-data", limit: maximumMultipartBytes, inflate: false }),
    async (request, response) => {
      if (!Buffer.isBuffer(request.body)) {
        response.status(400).json({ code: "TWO_PHOTOS_REQUIRED", message: "Upload both required photographs." });
        return;
      }
      const idempotencyKey = request.get("Idempotency-Key")!;
      const parsed = await parseMultipartSubmission(request.body, request.get("Content-Type") ?? "");

      let grantResponse: Response;
      try {
        grantResponse = await fetchImpl(`${config.upstreamBaseUrl}/api/private-photo-submissions/grants`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${config.operatorToken}`,
            Origin: config.upstreamOrigin,
          },
          body: JSON.stringify({ publicId: parsed.publicId }),
          signal: AbortSignal.timeout(8_000),
        });
      } catch {
        response.status(503).json(mapSubmissionError(503, "UPLOAD_UNAVAILABLE"));
        return;
      }

      const grantPayload = await readJsonSafe(grantResponse);
      const uploadGrant = typeof grantPayload?.uploadGrant === "string" ? grantPayload.uploadGrant : undefined;
      if (grantResponse.status !== 200 || !uploadGrant) {
        const mapped = mapSubmissionError(grantResponse.status, grantPayload?.code);
        response.status(mapped.status).json({ code: mapped.code, message: mapped.message });
        return;
      }

      const upstreamForm = new FormData();
      upstreamForm.append("kolam", new Blob([new Uint8Array(parsed.kolam.body)], { type: parsed.kolam.mimeType }), "kolam");
      upstreamForm.append(
        "verification",
        new Blob([new Uint8Array(parsed.verification.body)], { type: parsed.verification.mimeType }),
        "verification",
      );

      let uploadResponse: Response;
      try {
        uploadResponse = await fetchImpl(`${config.upstreamBaseUrl}/api/private-photo-submissions`, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${config.operatorToken}`,
            Origin: config.upstreamOrigin,
            "X-RIO-Upload-Grant": uploadGrant,
            "Idempotency-Key": idempotencyKey,
          },
          body: upstreamForm,
          signal: AbortSignal.timeout(25_000),
        });
      } catch {
        response.status(503).json(mapSubmissionError(503, "UPLOAD_UNAVAILABLE"));
        return;
      }

      const uploadPayload = await readJsonSafe(uploadResponse);
      if ((uploadResponse.status === 201 || uploadResponse.status === 200) &&
          typeof uploadPayload?.publicId === "string" && uploadPayload.publicId.startsWith("RIO-")) {
        response.status(uploadResponse.status).json({
          publicId: uploadPayload.publicId,
          participantPublicId: parsed.publicId,
        });
        return;
      }
      const mapped = mapSubmissionError(uploadResponse.status, uploadPayload?.code);
      response.status(mapped.status).json({ code: mapped.code, message: mapped.message });
    },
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
        message: "The request is too large. Each photograph must be 5 MB or smaller.",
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

  app.use(express.static(config.staticDir, { index: "index.html", dotfiles: "deny", extensions: false }));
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

function start() {
  const config = resolvePrivateWebsiteAdapterConfiguration();
  const { app } = createPrivateWebsiteAdapterApp(config);
  const server = app.listen(config.port, config.host, () => {
    console.log(`RIO private website adapter listening at http://${config.host}:${config.port}`);
  });
  server.requestTimeout = 35_000;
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
