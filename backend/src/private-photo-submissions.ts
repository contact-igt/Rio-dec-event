import { randomUUID } from "node:crypto";
import { Prisma, type PrismaClient } from "./generated/prisma/client.js";
import { privatePhotoKey, privatePhotoPrefix, type PrivatePhotoStorage, type SubmissionPhoto } from "./private-photo-storage.js";
import { legacyParticipantId } from "./participant-id.js";
import { shortSubmissionId } from "./submission-reference.js";
import { demoAccessDeadline } from "./demo-schedule.js";
import { finalRoundEligible, istEntryDate, lockCompetitionEntry, openCompetitionEntry, sameCompetitionRound } from "./competition-entry.js";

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
  prisma, storage, roundId, allowParticipant, now = Date.now, scheduled = false, comparePhotos = scheduled, clientWorkflow = false, demoFallbackDeadline, competitionId, photoPrefix = privatePhotoPrefix, official = false, revised = false, final = false, finalEntryPolicy = "DAILY",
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
  revised?: boolean;
  final?: boolean;
  finalEntryPolicy?: "DAILY" | "ONCE";
}) {
  const submissionPrefix = official ? "RIO-" : demoSubmissionPrefix;
  const owned = competitionId ? { competitionId } : {};
  const limit = revised ? 1 : 2;
  const activeEntryKey = (at = now()) => revised ? final && finalEntryPolicy === "ONCE" ? "FINAL" : istEntryDate(at) : undefined;
  async function remaining(db: Prisma.TransactionClient, participantId: string) {
    const entryKey = activeEntryKey();
    const completed = await db.submission.count({
      where: { participantId, status: "SUBMITTED", ...(entryKey ? { competitionId, entryKey } : { roundId }) },
    });
    return Math.max(0, limit - completed);
  }

  async function requireEligibility(db: Prisma.TransactionClient, registrationId: string) {
    if (final && (!competitionId || !await finalRoundEligible(db, competitionId, registrationId))) {
      throw new PrivatePhotoError(403, "FINAL_NOT_ELIGIBLE");
    }
  }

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
    if (!reference) return { registered: Boolean(participant), remaining: final || participant ? null : limit };
    if (!participant || (participant.publicId !== reference && participant.legacyPublicId !== reference)) {
      throw new PrivatePhotoError(401, "PARTICIPANT_AUTH_REQUIRED");
    }
    await eligibleParticipant(prisma, participant.publicId);
    if (final && (!competitionId || !await finalRoundEligible(prisma, competitionId, participant.publicId))) {
      return { registered: true, publicId: participant.publicId, remaining: 0, finalEligible: false };
    }
    return { registered: true, publicId: participant.publicId, remaining: await remaining(prisma, participant.id),
      ...(final ? { finalEligible: true } : {}) };
  }

  async function remainingAfterSubmission(reference: string) {
    const { id: participantId } = await eligibleParticipant(prisma, reference);
    return remaining(prisma, participantId);
  }

  async function requireOpenRound(db: Prisma.TransactionClient, registrationId?: string, atMs = now()) {
    if (clientWorkflow || competitionId) await lockCompetitionEntry(db);
    if (demoFallbackDeadline !== undefined && now() >= await demoAccessDeadline(db, demoFallbackDeadline)) {
      throw new PrivatePhotoError(409, "ROUND_CLOSED");
    }
    if (competitionId) {
      const current = await openCompetitionEntry(db, atMs);
      if (!sameCompetitionRound(current,{ competitionId,id:roundId }) || current?.revised !== revised || current.final !== final) {
        throw new PrivatePhotoError(409, "ROUND_CLOSED");
      }
      if (registrationId) await requireEligibility(db, registrationId);
      return;
    }
    const at = new Date(atMs).toISOString();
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
    await db.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`rio-private-uploads:${competitionId ?? roundId}:${participantId}`}, 0))::text AS locked`;
  }

  function manifest(submissionId: string, photos: readonly SubmissionPhoto[]) {
    return photos.map((photo) => ({
      submissionId, kind: photo.kind, objectKey: privatePhotoKey(roundId, submissionId, photo,photoPrefix),
      contentType: photo.contentType, sizeBytes: photo.body.length,
    }));
  }

  async function reserve(publicId: string, participantId: string, registrationId: string, photos: readonly SubmissionPhoto[], grantEndsAt: number) {
    return prisma.$transaction(async (db) => {
      await lockSlotSet(db, participantId);
      if (now() >= grantEndsAt) throw new PrivatePhotoError(401, "UPLOAD_GRANT_REQUIRED");
      const existing = await db.submission.findUnique({
        where: { publicId },
        select: { id: true, slot: true, participantId: true, roundId: true, status: true, reservationExpiresAt: true,
          ...(revised ? { entryKey: true } : {}),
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
        if (existing.status === "RESERVED" && revised && existing.entryKey !== activeEntryKey()) {
          throw new PrivatePhotoError(409, "ENTRY_DATE_CHANGED");
        }
        if (existing.status === "RESERVED" && existing.reservationExpiresAt && existing.reservationExpiresAt.getTime() <= now()) {
          await requireOpenRound(db, registrationId);
          await db.submission.update({ where: { id: existing.id },
            data: { reservationExpiresAt: new Date(now() + reservationLifetimeMs) }, select: { id: true } });
        }
        return { id: existing.id, slot: existing.slot };
      }

      await requireOpenRound(db, registrationId);
      const entryKey = activeEntryKey();
      let slot: number;
      if (entryKey) {
        const used = await db.submission.findFirst({ where: { competitionId, participantId, entryKey }, select: { status: true } });
        if (used?.status === "RESERVED") throw new PrivatePhotoError(429, "PHOTO_UPLOAD_BUSY");
        if (used) throw new PrivatePhotoError(409, entryKey === "FINAL" ? "FINAL_LIMIT_REACHED" : "DAILY_LIMIT_REACHED");
        const previous = await db.submission.findFirst({ where: { participantId, roundId }, orderBy: { slot: "desc" }, select: { slot: true } });
        slot = (previous?.slot ?? 0) + 1;
      } else {
        const used = await db.submission.findMany({ where: { participantId, roundId }, select: { slot: true, status: true } });
        const available = [1, 2].find((candidate) => used.every((item) => item.slot !== candidate));
        if (!available) {
          if (used.some(({ status }) => status === "RESERVED")) throw new PrivatePhotoError(429, "PHOTO_UPLOAD_BUSY");
          throw new PrivatePhotoError(409, "WEEKLY_LIMIT_REACHED");
        }
        slot = available;
      }
      const mainPhoto = photos.find((photo) => photo.kind === "MAIN");
      const verificationPhoto = photos.find((photo) => photo.kind === "VERIFICATION");
      if (!mainPhoto || !verificationPhoto || photos.length !== 2) {
        throw new PrivatePhotoError(400, "TWO_PHOTOS_REQUIRED");
      }
      if (mainPhoto.sha256 === verificationPhoto.sha256) throw new PrivatePhotoError(422, "IDENTICAL_PHOTOS");
      const id = randomUUID();
      await db.submission.create({
        data: { id, publicId, participantId, roundId, slot, ...owned, ...(entryKey ? { entryKey } : {}),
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
      reservation = await reserve(publicId, participantId, registrationId, photos, grantEndsAt);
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
        where: { id }, select: { status: true, reservationExpiresAt: true, ...(revised ? { entryKey: true } : {}) },
      });
      if (entry?.status === "SUBMITTED") return { publicId, submissionId, created: false };
      if (!entry?.reservationExpiresAt || entry.reservationExpiresAt.getTime() <= now()) {
        throw new PrivatePhotoError(409, "RESERVATION_EXPIRED");
      }
      await requireOpenRound(db, registrationId);
      if (revised && entry.entryKey !== activeEntryKey()) throw new PrivatePhotoError(409, "ENTRY_DATE_CHANGED");
      requireActiveGrant();
      const writes = await Promise.allSettled(photos.map(async (photo) => storage.put(privatePhotoKey(roundId, id, photo,photoPrefix), photo)));
      const failure = writes.find((write) => write.status === "rejected");
      if (failure) throw failure.reason;
      const submittedAt = now();
      await requireOpenRound(db, registrationId, submittedAt);
      if (revised && entry.entryKey !== activeEntryKey(submittedAt)) throw new PrivatePhotoError(409, "ENTRY_DATE_CHANGED");
      requireActiveGrant();
      if (entry.reservationExpiresAt.getTime() <= submittedAt) throw new PrivatePhotoError(409, "RESERVATION_EXPIRED");
      await db.submission.update({
        where: { id }, data: { status: "SUBMITTED", submittedAt: new Date(submittedAt), reservationExpiresAt: null },
        select: { id: true },
      });
      return { publicId, submissionId, created: true };
    }, transactionOptions).catch(async (error: unknown) => {
      if (revised) await releaseReservation(id, participantId).catch(() => {});
      throw error;
    });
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

  async function releaseReservation(id: string, participantId: string, expiredOnly = false) {
    await prisma.$transaction(async (db) => {
      await lockSlotSet(db, participantId);
      const entry = await db.submission.findUnique({
        where: { id }, select: { status: true, reservationExpiresAt: true, images: { select: { kind: true, objectKey: true } } },
      });
      if (entry?.status !== "RESERVED" || !entry.reservationExpiresAt ||
          (expiredOnly && entry.reservationExpiresAt.getTime() > now())) return;
      const prefix = `${photoPrefix}/${roundId}/${id}/`;
      if (entry.images.length !== 2 || entry.images.some(({ kind, objectKey }) =>
          !objectKey.startsWith(prefix) || !new RegExp(`^${kind.toLowerCase()}-[a-f0-9]{64}\\.(jpg|png)$`).test(objectKey.slice(prefix.length)))) {
        throw new Error("Unexpected private photo manifest");
      }
      for (const image of entry.images) await storage.remove(image.objectKey);
      await db.submissionImage.deleteMany({ where: { submissionId: id } });
      await db.submission.deleteMany({ where: { id, status: "RESERVED" } });
    }, transactionOptions);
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
        await releaseReservation(stale.id, stale.participantId, true);
      } catch {
        failed++;
      }
    }
    return failed;
  }

  return { checkParticipant: async (publicId: string) => {
      const participant = await eligibleParticipant(prisma, publicId);
      await requireEligibility(prisma, participant.publicId);
      return participant;
    },
    checkRound: async (db: Prisma.TransactionClient) => { if (competitionId) await requireOpenRound(db); },
    memberStatus, remainingAfterSubmission, submit, reconcileExpired };
}
