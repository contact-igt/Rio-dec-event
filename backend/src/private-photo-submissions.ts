import { randomUUID } from "node:crypto";
import { Prisma, type PrismaClient } from "./generated/prisma/client.js";
import { privatePhotoKey, privatePhotoPrefix, type PrivatePhotoStorage, type SubmissionPhoto } from "./private-photo-storage.js";
import { legacyParticipantId } from "./participant-id.js";
import { shortSubmissionId } from "./submission-reference.js";
import { demoAccessDeadline } from "./demo-schedule.js";
import { lockCompetitionEntry, openCompetitionEntry, sameCompetitionRound } from "./competition-entry.js";

const reservationLifetimeMs = 2 * 60_000;
const demoSubmissionPrefix = "RIO-DEMO-";
const transactionOptions = { maxWait: 3000, timeout: 30000 };

export type DemoParticipant = {
  name: string;
  relationName: string;
  age: number;
  whatsapp: string;
  email: string | null;
  locality: string;
  address: string;
};

export class PrivatePhotoError extends Error {
  constructor(readonly status: number, readonly code: string) {
    super(code);
  }
}

export function createPrivatePhotoSubmissions({
  prisma, storage, roundId, allowParticipant, now = Date.now, scheduled = false, comparePhotos = scheduled, clientWorkflow = false, demoFallbackDeadline, competitionId, photoPrefix = privatePhotoPrefix, official = false,
}: {
  prisma: PrismaClient;
  storage: PrivatePhotoStorage;
  roundId: string;
  allowParticipant: (participant: DemoParticipant) => boolean;
  now?: () => number;
  scheduled?: boolean;
  comparePhotos?: boolean;
  clientWorkflow?: boolean;
  demoFallbackDeadline?: number;
  competitionId?: string;
  photoPrefix?: string;
  official?: boolean;
}) {
  const submissionPrefix = official ? "RIO-" : demoSubmissionPrefix;
  const owned = competitionId ? { competitionId } : {};
  async function eligibleParticipant(db: Prisma.TransactionClient, publicId: string) {
    const select = { id: true, publicId: true, name: true, relationName: true, age: true, whatsapp: true,
      email: true, locality: true, address: true } as const;
    const participant = await db.participant.findUnique({ where: { publicId, ...owned }, select }) ??
      (legacyParticipantId.test(publicId) ? await db.participant.findUnique({ where: { legacyPublicId: publicId, ...owned }, select }) : null);
    if (!participant || !allowParticipant(participant)) throw new PrivatePhotoError(404, "FIXTURE_NOT_FOUND");
    return participant;
  }

  async function memberStatus(whatsapp: string, reference?: string) {
    const legacy = reference !== undefined && legacyParticipantId.test(reference);
    const participant = await prisma.participant.findFirst({
      where: { whatsapp, ...owned }, select: { publicId: true, id: true, legacyPublicId: legacy },
    });
    if (!reference) return { registered: Boolean(participant), remaining: participant ? null : 2 };
    if (!participant || (participant.publicId !== reference && participant.legacyPublicId !== reference)) {
      throw new PrivatePhotoError(401, "PARTICIPANT_AUTH_REQUIRED");
    }
    await eligibleParticipant(prisma, participant.publicId);
    const completed = await prisma.submission.count({ where: { participantId: participant.id, roundId, status: "SUBMITTED" } });
    return { registered: true, publicId: participant.publicId, remaining: Math.max(0, 2 - completed) };
  }

  async function remainingAfterSubmission(reference: string) {
    const { id: participantId } = await eligibleParticipant(prisma, reference);
    const completed = await prisma.submission.count({ where: { participantId, roundId, status: "SUBMITTED" } });
    return Math.max(0, 2 - completed);
  }

  async function requireOpenRound(db: Prisma.TransactionClient) {
    if (clientWorkflow || competitionId) await lockCompetitionEntry(db);
    if (demoFallbackDeadline !== undefined && now() >= await demoAccessDeadline(db, demoFallbackDeadline)) {
      throw new PrivatePhotoError(409, "ROUND_CLOSED");
    }
    if (competitionId) {
      if (!sameCompetitionRound(await openCompetitionEntry(db,now()),{ competitionId,id:roundId })) {
        throw new PrivatePhotoError(409, "ROUND_CLOSED");
      }
      return;
    }
    const at = new Date(now()).toISOString();
    const round = await db.$queryRaw<{ id: string }[]>`
      SELECT current_round.id FROM public.rounds AS current_round
      WHERE current_round.id = ${roundId}::uuid AND (current_round.status = 'OPEN' OR (${scheduled} AND current_round.status = 'PLANNED'))
        AND current_round.opens_at <= ${at}::timestamptz AND current_round.closes_at > ${at}::timestamptz
        AND NOT EXISTS (
          SELECT 1 FROM public.rounds AS other_round
          WHERE other_round.id <> current_round.id AND (other_round.status = 'OPEN' OR (${scheduled} AND other_round.status = 'PLANNED'))
            AND other_round.opens_at <= ${at}::timestamptz AND other_round.closes_at > ${at}::timestamptz
        )
    `;
    if (!round.length) throw new PrivatePhotoError(409, "ROUND_CLOSED");
  }

  async function lockSlotSet(db: Prisma.TransactionClient, participantId: string) {
    await db.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`rio-private-uploads:${roundId}:${participantId}`}, 0))::text AS locked`;
  }

  function manifest(submissionId: string, photos: readonly SubmissionPhoto[]) {
    return photos.map((photo) => ({
      submissionId, kind: photo.kind, objectKey: privatePhotoKey(roundId, submissionId, photo,photoPrefix),
      contentType: photo.contentType, sizeBytes: photo.body.length,
    }));
  }

  async function reserve(publicId: string, participantId: string, photos: readonly SubmissionPhoto[], grantEndsAt: number) {
    return prisma.$transaction(async (db) => {
      await lockSlotSet(db, participantId);
      if (now() >= grantEndsAt) throw new PrivatePhotoError(401, "UPLOAD_GRANT_REQUIRED");
      const existing = await db.submission.findUnique({
        where: { publicId },
        select: { id: true, slot: true, participantId: true, roundId: true, status: true, reservationExpiresAt: true,
          images: { select: { kind: true, objectKey: true, contentType: true, sizeBytes: true } } },
      });
      if (existing) {
        const expected = manifest(existing.id, photos);
        const equal = existing.images.length === expected.length && expected.every((image) =>
          existing.images.some((stored) => stored.kind === image.kind && stored.objectKey === image.objectKey &&
            stored.contentType === image.contentType && stored.sizeBytes === image.sizeBytes));
        if (existing.participantId !== participantId || existing.roundId !== roundId || !equal) {
          throw new PrivatePhotoError(409, "UPLOAD_KEY_CONFLICT");
        }
        if (existing.status === "RESERVED" && existing.reservationExpiresAt && existing.reservationExpiresAt.getTime() <= now()) {
          await requireOpenRound(db);
          await db.submission.update({ where: { id: existing.id },
            data: { reservationExpiresAt: new Date(now() + reservationLifetimeMs) }, select: { id: true } });
        }
        return { id: existing.id, slot: existing.slot };
      }

      await requireOpenRound(db);
      const used = await db.submission.findMany({ where: { participantId, roundId }, select: { slot: true, status: true } });
      const slot = [1, 2].find((candidate) => used.every((item) => item.slot !== candidate));
      if (!slot) {
        if (used.some(({ status }) => status === "RESERVED")) throw new PrivatePhotoError(429, "PHOTO_UPLOAD_BUSY");
        throw new PrivatePhotoError(409, "WEEKLY_LIMIT_REACHED");
      }
      const mainPhoto = photos.find((photo) => photo.kind === "MAIN");
      const verificationPhoto = photos.find((photo) => photo.kind === "VERIFICATION");
      if (!mainPhoto || !verificationPhoto || photos.length !== 2) {
        throw new PrivatePhotoError(400, "TWO_PHOTOS_REQUIRED");
      }
      if (mainPhoto.sha256 === verificationPhoto.sha256) throw new PrivatePhotoError(422, "IDENTICAL_PHOTOS");
      const id = randomUUID();
      await db.submission.create({
        data: { id, publicId, participantId, roundId, slot, ...owned,
          reservationExpiresAt: new Date(now() + reservationLifetimeMs) },
        select: { id: true },
      });
      await db.submissionImage.createMany({ data: manifest(id, photos).map((image, index) => comparePhotos
        ? { ...image, sha256: photos[index].sha256, perceptualHash: photos[index].perceptualHash }
        : image) });
      if (comparePhotos) {
        for (let index = 0; index < photos.length; index++) {
          await db.$executeRaw`UPDATE public.submission_images SET filename_hash=${photos[index].filenameHash ?? null}
            WHERE submission_id=${id}::uuid AND kind::text=${photos[index].kind}`;
        }
      }
      return { id, slot };
    }, transactionOptions);
  }

  async function submit(participantRef: string, requestId: string, photos: readonly SubmissionPhoto[], grantEndsAt: number, week?: number) {
    function requireActiveGrant() {
      if (now() >= grantEndsAt) throw new PrivatePhotoError(401, "UPLOAD_GRANT_REQUIRED");
    }
    requireActiveGrant();
    const { id: participantId, publicId: registrationId } = await eligibleParticipant(prisma, participantRef);
    const publicId = submissionPrefix + requestId;
    let reservation: { id: string; slot: number };
    try {
      requireActiveGrant();
      reservation = await reserve(publicId, participantId, photos, grantEndsAt);
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
        throw new PrivatePhotoError(409, "UPLOAD_KEY_CONFLICT");
      }
      throw error;
    }

    const { id, slot } = reservation;
    const submissionId = week === undefined ? undefined : shortSubmissionId(registrationId, week, slot);
    // Commit the manifest before any external write so interrupted uploads remain discoverable.
    const result = await prisma.$transaction(async (db) => {
      await lockSlotSet(db, participantId);
      requireActiveGrant();
      const entry = await db.submission.findUnique({
        where: { id }, select: { status: true, reservationExpiresAt: true },
      });
      if (entry?.status === "SUBMITTED") return { publicId, submissionId, created: false };
      if (!entry?.reservationExpiresAt || entry.reservationExpiresAt.getTime() <= now()) {
        throw new PrivatePhotoError(409, "RESERVATION_EXPIRED");
      }
      await requireOpenRound(db);
      requireActiveGrant();
      const writes = await Promise.allSettled(photos.map(async (photo) => storage.put(privatePhotoKey(roundId, id, photo,photoPrefix), photo)));
      const failure = writes.find((write) => write.status === "rejected");
      if (failure) throw failure.reason;
      await requireOpenRound(db);
      requireActiveGrant();
      if (entry.reservationExpiresAt.getTime() <= now()) throw new PrivatePhotoError(409, "RESERVATION_EXPIRED");
      await db.submission.update({
        where: { id }, data: { status: "SUBMITTED", submittedAt: new Date(now()), reservationExpiresAt: null },
        select: { id: true },
      });
      return { publicId, submissionId, created: true };
    }, transactionOptions);
    if (comparePhotos) {
      try {
        await prisma.$queryRaw`SELECT public.check_submission_photos(${id}::uuid)::text`;
      } catch {
        await prisma.$executeRaw`UPDATE public.submissions SET photo_check_status='FAILED'
          WHERE id=${id}::uuid AND photo_check_status='PENDING'`.catch(() => {});
      }
    }
    return result;
  }

  async function reconcileExpired() {
    const expired = await prisma.submission.findMany({
      where: { roundId, status: "RESERVED", reservationExpiresAt: { lte: new Date(now()) },
        publicId: { startsWith: submissionPrefix } },
      select: { id: true, participantId: true },
      orderBy: { reservationExpiresAt: "asc" },
      take: 5,
    });
    let failed = 0;
    for (const stale of expired) {
      try {
        await prisma.$transaction(async (db) => {
          await lockSlotSet(db, stale.participantId);
          const entry = await db.submission.findUnique({
            where: { id: stale.id },
            select: { status: true, reservationExpiresAt: true, images: { select: { kind: true, objectKey: true } } },
          });
          if (entry?.status !== "RESERVED" || !entry.reservationExpiresAt ||
              entry.reservationExpiresAt.getTime() > now()) return;
          const prefix = `${photoPrefix}/${roundId}/${stale.id}/`;
          if (entry.images.length !== 2 || entry.images.some(({ kind, objectKey }) =>
            !objectKey.startsWith(prefix) ||
            !new RegExp(`^${kind.toLowerCase()}-[a-f0-9]{64}\\.(jpg|png)$`).test(objectKey.slice(prefix.length)))) {
            throw new Error("Unexpected private photo manifest");
          }
          for (const image of entry.images) await storage.remove(image.objectKey);
          await db.submissionImage.deleteMany({ where: { submissionId: stale.id } });
          await db.submission.deleteMany({ where: { id: stale.id, status: "RESERVED" } });
        }, transactionOptions);
      } catch {
        failed++;
      }
    }
    return failed;
  }

  return { checkParticipant: (publicId: string) => eligibleParticipant(prisma, publicId),
    checkRound: async (db: Prisma.TransactionClient) => { if (competitionId) await requireOpenRound(db); },
    memberStatus, remainingAfterSubmission, submit, reconcileExpired };
}
