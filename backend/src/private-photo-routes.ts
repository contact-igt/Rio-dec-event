import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import Busboy from "busboy";
import express, { type ErrorRequestHandler } from "express";
import sharp from "sharp";
import { createPrivatePhotoSubmissions, PrivatePhotoError } from "./private-photo-submissions.js";
import { normalizePrivateDemoMobile } from "./registration.js";
import type { SubmissionPhoto } from "./private-photo-storage.js";
import { isParticipantId } from "./participant-id.js";
import { boundedPhotoUpload } from "./bounded-photo-upload.js";
import { detectPerson } from "./person-photo.js";
import { competitionIdPattern } from "./competition-identity.js";

export const privatePhotoUuid = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
import { maximumPhotoBytes, maximumPhotoPixels, multipartPhotoLimit } from "./photo-upload-limits.js";
const grantLifetimeMs = 10 * 60_000;
const names = { kolam: "MAIN", verification: "VERIFICATION" } as const;
const jpegSignature = Buffer.from([0xff, 0xd8, 0xff]);
const pngSignature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

type RawPhoto = { kind: SubmissionPhoto["kind"]; mimeType: string; body: Buffer; filename?: string };

function filenameFingerprint(filename: string | undefined) {
  const stem = filename?.split(/[/\\]/).pop()?.normalize("NFKC").toLowerCase()
    .replace(/\.[^.]+$/, "").replace(/(?:\s*\(\d+\)|[-_\s]+copy(?:[-_\s]*\d+)?)$/, "")
    .replace(/[^\p{L}\p{N}]/gu, "");
  return stem && stem.length >= 5 ? createHash("sha256").update(stem).digest("hex") : undefined;
}

function readPhotoParts(body: Buffer, contentType: string, maximumFileBytes: number): Promise<RawPhoto[]> {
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
        file.on("end", () => photos.push({ kind: names[name], mimeType: info.mimeType, body: Buffer.concat(chunks), filename: info.filename }));
      });
      for (const event of ["error", "fieldsLimit", "filesLimit", "partsLimit"]) parser.on(event, invalid);
      parser.on("close", () => photos.length === 2 ? resolve(photos) : invalid());
      parser.end(body);
    } catch {
      invalid();
    }
  });
}

export async function decodePhoto(photo: RawPhoto, maximumFileBytes: number): Promise<SubmissionPhoto> {
  if (photo.body.length > maximumFileBytes) throw new PrivatePhotoError(413, "PHOTO_TOO_LARGE");
  const format = photo.body.subarray(0, jpegSignature.length).equals(jpegSignature) ? "jpeg"
    : photo.body.subarray(0, pngSignature.length).equals(pngSignature) ? "png" : undefined;
  if (!format || photo.mimeType !== `image/${format}`) throw new PrivatePhotoError(415, "PHOTO_TYPE_UNSUPPORTED");

  let perceptualHash: string;
  try {
    const image = sharp(photo.body, { failOn: "error", limitInputPixels: maximumPhotoPixels });
    const info = await image.metadata();
    if (info.format !== format || (info.pages ?? 1) !== 1 || !info.width || !info.height ||
        info.width * info.height > maximumPhotoPixels) throw new Error("Unsupported photo dimensions");
    // Hash the oriented visual pixels while preserving photo.body byte-for-byte for S3 storage.
    const pixels = await sharp(photo.body, { failOn: "error", limitInputPixels: maximumPhotoPixels })
      .rotate().resize(9, 8, { fit: "fill" }).removeAlpha().toColourspace("b-w").raw().toBuffer();
    let bits = 0n;
    for (let row = 0; row < 8; row++) {
      for (let column = 0; column < 8; column++) {
        const offset = row * 9 + column;
        bits = (bits << 1n) | BigInt(pixels[offset] > pixels[offset + 1]);
      }
    }
    perceptualHash = bits.toString(16).padStart(16, "0");
  } catch {
    throw new PrivatePhotoError(422, "PHOTO_INVALID");
  }
  return { kind: photo.kind, contentType: `image/${format}`, body: photo.body,
    sha256: createHash("sha256").update(photo.body).digest("hex"), perceptualHash, filenameHash: filenameFingerprint(photo.filename) };
}

let activePersonChecks = 0;
export async function requirePerson(body: Buffer, detector = detectPerson) {
  if (activePersonChecks >= 2) throw new PrivatePhotoError(429, "PHOTO_UPLOAD_BUSY");
  activePersonChecks++;
  let result: Awaited<ReturnType<typeof detectPerson>>;
  try { result = await detector(body); }
  catch { throw new PrivatePhotoError(503, "PERSON_CHECK_UNAVAILABLE"); }
  finally { activePersonChecks--; }
  if (result === "absent") throw new PrivatePhotoError(422, "PERSON_NOT_DETECTED");
  if (result !== "present") throw new PrivatePhotoError(422, "PERSON_CHECK_INCONCLUSIVE");
}

function privateUploadGrant(token: string, expiresAt: number, now: () => number) {
  const secret = createHmac("sha256", token).update("RIO private round-scoped photos").digest();
  const sign = (payload: string) => createHmac("sha256", secret).update(payload).digest();
  return {
    issue(publicId: string, roundId: string, closesAtMs = Infinity, competitionId?: string) {
      const payload = [publicId,roundId,...(competitionId ? [competitionId] : []),Math.min(expiresAt,now()+grantLifetimeMs,closesAtMs)].join(".");
      return `${payload}.${sign(payload).toString("base64url")}`;
    },
    verify(value: string | undefined) {
      const parts = (value ?? "").split(".");
      if (parts.length !== 4 && parts.length !== 5) throw new PrivatePhotoError(401, "UPLOAD_GRANT_REQUIRED");
      const [participantRef,roundId] = parts;
      const competitionId = parts.length === 5 ? parts[2] : undefined;
      const [deadline,proof] = parts.slice(-2);
      if (!isParticipantId(participantRef) || !privatePhotoUuid.test(roundId ?? "") ||
          (competitionId !== undefined && !competitionIdPattern.test(competitionId)) ||
          !/^\d{13}$/.test(deadline ?? "") || !/^[A-Za-z0-9_-]{43}$/.test(proof ?? "") || Number(deadline) <= now() ||
          Number(deadline) > expiresAt) throw new PrivatePhotoError(401, "UPLOAD_GRANT_REQUIRED");
      const signature = Buffer.from(proof, "base64url");
      if (signature.toString("base64url") !== proof ||
          !timingSafeEqual(signature, sign(parts.slice(0,-1).join(".")))) {
        throw new PrivatePhotoError(401, "UPLOAD_GRANT_REQUIRED");
      }
      return { participantRef, roundId, competitionId, grantEndsAt: Number(deadline) };
    },
  };
}

export function privatePhotoRoutes(
  submissions: ReturnType<typeof createPrivatePhotoSubmissions> | undefined,
  { token, roundId, expiresAt, origin, now, openRound, indianMobiles = false, privateMemberLookup = false, personDetector = detectPerson, profileDb, maximumFileBytes = maximumPhotoBytes }: {
    token: string; roundId?: string; expiresAt: number; origin: string; now: () => number;
    openRound?: () => Promise<{ id: string; number: number; closesAtMs?: number; competitionId?: string; revised?: boolean; final?: boolean; finalEntryPolicy?: "DAILY" | "ONCE"; service: ReturnType<typeof createPrivatePhotoSubmissions> }>;
    indianMobiles?: boolean;
    privateMemberLookup?: boolean;
    personDetector?: typeof detectPerson;
    maximumFileBytes?: number;
    profileDb?: import("./generated/prisma/client.js").PrismaClient;
  },
) {
  const router = express.Router();
  const grant = privateUploadGrant(token, expiresAt, now);
  async function current() {
    if (openRound) return openRound();
    if (!roundId || !submissions) throw new PrivatePhotoError(409, "ROUND_CLOSED");
    return { id: roundId, number: undefined, closesAtMs: undefined, competitionId:undefined, revised:false, final:false, finalEntryPolicy:undefined, service: submissions };
  }
  router.use((request, _response, next) => {
    if (request.get("Origin") !== origin) throw new PrivatePhotoError(403, "ORIGIN_NOT_ALLOWED");
    if (now() >= expiresAt) throw new PrivatePhotoError(401, "UNAUTHORIZED");
    next();
  });
  if (openRound) router.post("/member-status", express.json({ limit: "4kb", inflate: false }), async (request, response) => {
    const phone = normalizePrivateDemoMobile(request.body?.whatsapp, indianMobiles);
    const reference: unknown = request.body?.publicId;
    if (!phone || (reference !== undefined && !isParticipantId(reference))) {
      throw new PrivatePhotoError(400, "INVALID_PARTICIPANT_INPUT");
    }
    const round = await current();
    const context = round.competitionId ? { competitionId:round.competitionId,roundId:round.id } : {};
    if (request.body?.profile !== undefined && round.competitionId &&
        (request.body.competitionId !== round.competitionId || request.body.roundId !== round.id)) throw new PrivatePhotoError(409,"ROUND_CLOSED");
    const policy = round.revised ? { allowance: round.final && round.finalEntryPolicy === "ONCE" ? "FINAL_ONCE" : "DAILY", final: Boolean(round.final) } : {};
    if (privateMemberLookup && reference === undefined) return response.json({ ...context, ...policy, week: round.number,
      registered: false, remaining: round.final ? null : round.revised ? 1 : 2 });
    const status = await round.service.memberStatus(phone, reference);
    let missingProfile: { address: boolean; instagram: boolean; consent: boolean } | undefined;
    if (profileDb && reference && status.registered) {
      const where = { whatsapp: phone, ...round.competitionId && { competitionId:round.competitionId },
        OR: [{ publicId: reference }, { legacyPublicId: reference }] };
      const person = await profileDb.participant.findFirst({ where, select: {
        address: true, instagramConfirmedAt: true, photoUsageRecordedAt: true,
      } });
      if (!person) throw new PrivatePhotoError(401, "UNAUTHORIZED");
      missingProfile = { address: !person.address.trim(), instagram: !person.instagramConfirmedAt, consent: !person.photoUsageRecordedAt };
      const patch = request.body?.profile;
      if (patch !== undefined) {
        const address = typeof patch?.address === "string" ? patch.address.trim().normalize("NFC") : "";
        if (!patch || typeof patch !== "object" || Array.isArray(patch) ||
            missingProfile.address && (!address || address.length > 500 || address.includes("\0")) ||
            missingProfile.instagram && patch.instagramConfirmed !== true ||
            typeof patch.photoUsageConsent !== "boolean") return response.status(422).json({ code: "PROFILE_REQUIRED" });
        const recordedAt = new Date(now());
        await profileDb.$transaction(async (tx) => {
          if (now() >= expiresAt || (round.closesAtMs !== undefined && now() >= round.closesAtMs)) {
            throw new PrivatePhotoError(409, "ROUND_CLOSED");
          }
          await round.service.checkRound(tx);
          if (missingProfile?.address) await tx.participant.updateMany({ where: { ...where, address: person.address }, data: { address } });
          if (missingProfile?.instagram) await tx.participant.updateMany({ where: { ...where, instagramConfirmedAt: null }, data: { instagramConfirmedAt: recordedAt } });
          if (missingProfile?.consent) await tx.participant.updateMany({ where: { ...where, photoUsageRecordedAt: null },
            data: { photoUsageConsent: patch.photoUsageConsent, photoUsageRecordedAt: recordedAt } });
        });
        missingProfile = { address: false, instagram: false, consent: false };
      }
    }
    return response.json({ ...status, ...context, ...policy, week: round.number, ...(missingProfile ? { missingProfile } : {}) });
  });
  router.post("/grants", express.json({ limit: "1kb", inflate: false }), async (request, response) => {
    const publicId: unknown = request.body?.publicId;
    if (!isParticipantId(publicId)) {
      throw new PrivatePhotoError(400, "FIXTURE_REFERENCE_REQUIRED");
    }
    if (now() >= expiresAt) throw new PrivatePhotoError(401, "UNAUTHORIZED");
    const round = await current();
    if (round.competitionId && (request.body?.competitionId !== round.competitionId || request.body?.roundId !== round.id)) {
      throw new PrivatePhotoError(409,"ROUND_CLOSED");
    }
    await round.service.checkParticipant(publicId);
    if (profileDb) {
      const person = await profileDb.participant.findFirst({
        where: { ...round.competitionId && { competitionId:round.competitionId }, OR: [{ publicId }, { legacyPublicId: publicId }] },
        select: { address: true, instagramConfirmedAt: true, photoUsageRecordedAt: true },
      });
      if (!person?.address.trim() || !person.instagramConfirmedAt || !person.photoUsageRecordedAt) throw new PrivatePhotoError(422, "PROFILE_REQUIRED");
    }
    if (now() >= expiresAt) throw new PrivatePhotoError(401, "UNAUTHORIZED");
    response.json({ uploadGrant: grant.issue(publicId, round.id, round.closesAtMs, round.competitionId) });
  });
  router.post("/check-person", (request, _response, next) => {
    if (!request.is(["image/jpeg", "image/png"])) throw new PrivatePhotoError(415, "PHOTO_TYPE_UNSUPPORTED");
    next();
  }, boundedPhotoUpload(maximumFileBytes, async (request, response) => {
    if (!Buffer.isBuffer(request.body)) throw new PrivatePhotoError(422, "PHOTO_INVALID");
    const photo = await decodePhoto({ kind: "VERIFICATION", mimeType: request.get("Content-Type")!, body: request.body }, maximumFileBytes);
    await requirePerson(photo.body, personDetector);
    response.sendStatus(204);
  }, ["image/jpeg", "image/png"]));
  router.post("/", (request, _response, next) => {
    grant.verify(request.get("X-RIO-Upload-Grant"));
    if (!privatePhotoUuid.test(request.get("Idempotency-Key") ?? "")) {
      throw new PrivatePhotoError(400, "UPLOAD_KEY_REQUIRED");
    }
    if (!request.is("multipart/form-data")) throw new PrivatePhotoError(415, "MULTIPART_REQUIRED");
    next();
  }, boundedPhotoUpload(multipartPhotoLimit(maximumFileBytes), async (request, response) => {
    grant.verify(request.get("X-RIO-Upload-Grant"));
    if (!Buffer.isBuffer(request.body)) throw new PrivatePhotoError(400, "TWO_PHOTOS_REQUIRED");
    const parts = await readPhotoParts(request.body, request.get("Content-Type") ?? "", maximumFileBytes);
    const photos = [];
    for (const part of parts) photos.push(await decodePhoto(part, maximumFileBytes));
    const main = photos.find(photo => photo.kind === "MAIN")!;
    const person = photos.find(photo => photo.kind === "VERIFICATION")!;
    if (main.sha256 === person.sha256) throw new PrivatePhotoError(422, "IDENTICAL_PHOTOS");
    await requirePerson(person.body, personDetector);
    const { participantRef, roundId: authorizedRound, competitionId, grantEndsAt } = grant.verify(request.get("X-RIO-Upload-Grant"));
    const round = await current();
    if (round.id !== authorizedRound || round.competitionId !== competitionId) throw new PrivatePhotoError(409, "ROUND_CLOSED");
    const result = await round.service.submit(participantRef, request.get("Idempotency-Key")!, photos, grantEndsAt, round.number);
    const status = openRound ? { week: round.number, ...(round.revised ? { final: Boolean(round.final), allowance: round.final && round.finalEntryPolicy === "ONCE" ? "FINAL_ONCE" : "DAILY" } : {}), remaining: await round.service.remainingAfterSubmission(participantRef) } : {};
    response.status(result.created ? 201 : 200).json({ publicId: result.publicId, submissionId: result.submissionId, ...status });
  }));
  const reportError: ErrorRequestHandler = (error, _request, response, _next) => {
    if (error instanceof PrivatePhotoError) {
      if (error.status === 429) response.set("Retry-After", "2");
      response.status(error.status).json({ code: error.code });
    }
    else if (error.status === 413) response.status(413).json({ code: "PHOTO_TOO_LARGE" });
    else if (error.status === 400 || error.status === 415) {
      response.status(error.status).json({ code: "INVALID_REQUEST" });
    } else response.status(503).json({ code: "UPLOAD_UNAVAILABLE" });
  };
  router.use(reportError);
  return router;
}
