import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import Busboy from "busboy";
import express, { type ErrorRequestHandler } from "express";
import sharp from "sharp";
import { createPrivatePhotoSubmissions, PrivatePhotoError } from "./private-photo-submissions.js";
import type { SubmissionPhoto } from "./private-photo-storage.js";

export const privatePhotoUuid = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const maximumFileBytes = 5 * 1024 * 1024;
const maximumPixels = 16_000_000;
const grantLifetimeMs = 10 * 60_000;
const names = { kolam: "MAIN", verification: "VERIFICATION" } as const;
const jpegSignature = Buffer.from([0xff, 0xd8, 0xff]);
const pngSignature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

type RawPhoto = { kind: SubmissionPhoto["kind"]; mimeType: string; body: Buffer };

function readPhotoParts(body: Buffer, contentType: string): Promise<RawPhoto[]> {
  return new Promise((resolve, reject) => {
    const invalid = () => reject(new PrivatePhotoError(400, "TWO_PHOTOS_REQUIRED"));
    const seen = new Set<string>();
    const photos: RawPhoto[] = [];
    try {
      const parser = Busboy({
        headers: { "content-type": contentType },
        limits: { fields: 0, files: 2, parts: 3, fileSize: maximumFileBytes + 1 },
      });
      parser.on("file", (name, file, info) => {
        file.on("error", invalid);
        if ((name !== "kolam" && name !== "verification") || seen.has(name) ||
            !["binary", "7bit", "8bit"].includes(info.encoding)) {
          file.resume();
          invalid();
          return;
        }
        seen.add(name);
        const chunks: Buffer[] = [];
        file.on("limit", () => reject(new PrivatePhotoError(413, "PHOTO_TOO_LARGE")));
        file.on("data", (chunk: Buffer) => chunks.push(chunk));
        file.on("end", () => photos.push({ kind: names[name], mimeType: info.mimeType, body: Buffer.concat(chunks) }));
      });
      for (const event of ["error", "fieldsLimit", "filesLimit", "partsLimit"]) parser.on(event, invalid);
      parser.on("close", () => photos.length === 2 ? resolve(photos) : invalid());
      parser.end(body);
    } catch {
      invalid();
    }
  });
}

async function decodePhoto(photo: RawPhoto): Promise<SubmissionPhoto> {
  if (photo.body.length > maximumFileBytes) throw new PrivatePhotoError(413, "PHOTO_TOO_LARGE");
  const format = photo.body.subarray(0, jpegSignature.length).equals(jpegSignature) ? "jpeg"
    : photo.body.subarray(0, pngSignature.length).equals(pngSignature) ? "png" : undefined;
  if (!format || photo.mimeType !== `image/${format}`) throw new PrivatePhotoError(415, "PHOTO_TYPE_UNSUPPORTED");

  let body: Buffer;
  try {
    const image = sharp(photo.body, { failOn: "warning", limitInputPixels: maximumPixels });
    const info = await image.metadata();
    if (info.format !== format || (info.pages ?? 1) !== 1 || !info.width || !info.height ||
        info.width * info.height > maximumPixels) throw new Error("Unsupported photo dimensions");
    body = await image.rotate().toFormat(format).toBuffer();
  } catch {
    throw new PrivatePhotoError(422, "PHOTO_INVALID");
  }
  if (body.length > maximumFileBytes) throw new PrivatePhotoError(413, "PHOTO_TOO_LARGE");
  return { kind: photo.kind, contentType: `image/${format}`, body,
    sha256: createHash("sha256").update(body).digest("hex") };
}

function privateUploadGrant(token: string, roundId: string, expiresAt: number, now: () => number) {
  const secret = createHmac("sha256", token).update(`RIO private photos ${roundId}`).digest();
  const sign = (payload: string) => createHmac("sha256", secret).update(payload).digest();
  return {
    issue(publicId: string) {
      const payload = `${publicId}.${Math.min(expiresAt, now() + grantLifetimeMs)}`;
      return `${payload}.${sign(payload).toString("base64url")}`;
    },
    verify(value: string | undefined) {
      const match = /^RIO-([a-f0-9-]{36})\.(\d{13})\.([A-Za-z0-9_-]{43})$/.exec(value ?? "");
      if (!match || !privatePhotoUuid.test(match[1]) || Number(match[2]) <= now() ||
          Number(match[2]) > expiresAt) throw new PrivatePhotoError(401, "UPLOAD_GRANT_REQUIRED");
      const signature = Buffer.from(match[3], "base64url");
      if (signature.toString("base64url") !== match[3] ||
          !timingSafeEqual(signature, sign(`RIO-${match[1]}.${match[2]}`))) {
        throw new PrivatePhotoError(401, "UPLOAD_GRANT_REQUIRED");
      }
      return { participantRef: `RIO-${match[1]}`, grantEndsAt: Number(match[2]) };
    },
  };
}

export function privatePhotoRoutes(
  submissions: ReturnType<typeof createPrivatePhotoSubmissions>,
  { token, roundId, expiresAt, origin, now }: {
    token: string; roundId: string; expiresAt: number; origin: string; now: () => number;
  },
) {
  const router = express.Router();
  const grant = privateUploadGrant(token, roundId, expiresAt, now);
  let inFlight = 0;
  router.use((request, response, next) => {
    if (request.get("Origin") !== origin) throw new PrivatePhotoError(403, "ORIGIN_NOT_ALLOWED");
    if (now() >= expiresAt) throw new PrivatePhotoError(401, "UNAUTHORIZED");
    if (inFlight >= 2) throw new PrivatePhotoError(429, "PHOTO_UPLOAD_BUSY");
    inFlight++;
    let released = false;
    const release = () => {
      if (released) return;
      released = true;
      inFlight--;
    };
    response.once("close", release);
    response.once("finish", release);
    next();
  });
  router.post("/grants", express.json({ limit: "1kb", inflate: false }), async (request, response) => {
    const publicId: unknown = request.body?.publicId;
    if (typeof publicId !== "string" || !publicId.startsWith("RIO-") || !privatePhotoUuid.test(publicId.slice(4))) {
      throw new PrivatePhotoError(400, "FIXTURE_REFERENCE_REQUIRED");
    }
    if (now() >= expiresAt) throw new PrivatePhotoError(401, "UNAUTHORIZED");
    await submissions.checkParticipant(publicId);
    if (now() >= expiresAt) throw new PrivatePhotoError(401, "UNAUTHORIZED");
    response.json({ uploadGrant: grant.issue(publicId) });
  });
  router.post("/", (request, _response, next) => {
    grant.verify(request.get("X-RIO-Upload-Grant"));
    if (!privatePhotoUuid.test(request.get("Idempotency-Key") ?? "")) {
      throw new PrivatePhotoError(400, "UPLOAD_KEY_REQUIRED");
    }
    if (!request.is("multipart/form-data")) throw new PrivatePhotoError(415, "MULTIPART_REQUIRED");
    next();
  }, express.raw({ type: "multipart/form-data", limit: "11mb", inflate: false }), async (request, response) => {
    grant.verify(request.get("X-RIO-Upload-Grant"));
    if (!Buffer.isBuffer(request.body)) throw new PrivatePhotoError(400, "TWO_PHOTOS_REQUIRED");
    const parts = await readPhotoParts(request.body, request.get("Content-Type") ?? "");
    const photos = await Promise.all(parts.map(decodePhoto));
    const { participantRef, grantEndsAt } = grant.verify(request.get("X-RIO-Upload-Grant"));
    const result = await submissions.submit(participantRef, request.get("Idempotency-Key")!, photos, grantEndsAt);
    response.status(result.created ? 201 : 200).json({ publicId: result.publicId });
  });
  const reportError: ErrorRequestHandler = (error, _request, response, _next) => {
    if (error instanceof PrivatePhotoError) response.status(error.status).json({ code: error.code });
    else if (error.status === 413) response.status(413).json({ code: "PHOTO_TOO_LARGE" });
    else if (error.status === 400 || error.status === 415) {
      response.status(error.status).json({ code: "INVALID_REQUEST" });
    } else response.status(503).json({ code: "UPLOAD_UNAVAILABLE" });
  };
  router.use(reportError);
  return router;
}
