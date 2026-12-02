BEGIN;

CREATE TYPE "RoundStatus" AS ENUM ('PLANNED', 'OPEN', 'CLOSED');
CREATE TYPE "SubmissionStatus" AS ENUM ('RESERVED', 'SUBMITTED');
CREATE TYPE "ImageKind" AS ENUM ('MAIN', 'VERIFICATION');

CREATE TABLE "participants" (
    "id" UUID PRIMARY KEY,
    "public_id" TEXT NOT NULL CONSTRAINT "participants_public_id_key" UNIQUE,
    "whatsapp" VARCHAR(16) NOT NULL CONSTRAINT "participants_whatsapp_key" UNIQUE,
    "name" TEXT NOT NULL,
    "relation_name" TEXT NOT NULL,
    "age" INTEGER NOT NULL,
    "email" TEXT,
    "locality" TEXT NOT NULL,
    "address" TEXT NOT NULL,
    "consent_at" TIMESTAMPTZ(3) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    CONSTRAINT "participants_age_check" CHECK ("age" >= 18),
    CONSTRAINT "participants_whatsapp_check" CHECK ("whatsapp" ~ '^[+][1-9][0-9]{1,14}$')
);

CREATE TABLE "rounds" (
    "id" UUID PRIMARY KEY,
    "number" INTEGER NOT NULL CONSTRAINT "rounds_number_key" UNIQUE,
    "opens_at" TIMESTAMPTZ(3) NOT NULL,
    "closes_at" TIMESTAMPTZ(3) NOT NULL,
    "status" "RoundStatus" NOT NULL DEFAULT 'PLANNED',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    CONSTRAINT "rounds_number_check" CHECK ("number" > 0),
    CONSTRAINT "rounds_dates_check" CHECK ("opens_at" < "closes_at")
);

CREATE TABLE "submissions" (
    "id" UUID PRIMARY KEY,
    "public_id" TEXT NOT NULL CONSTRAINT "submissions_public_id_key" UNIQUE,
    "participant_id" UUID NOT NULL,
    "round_id" UUID NOT NULL,
    "slot" INTEGER NOT NULL,
    "status" "SubmissionStatus" NOT NULL DEFAULT 'RESERVED',
    "reservation_expires_at" TIMESTAMPTZ(3),
    "submitted_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    CONSTRAINT "submissions_participant_id_fkey" FOREIGN KEY ("participant_id") REFERENCES "participants"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "submissions_round_id_fkey" FOREIGN KEY ("round_id") REFERENCES "rounds"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "submissions_participant_id_round_id_slot_key" UNIQUE ("participant_id", "round_id", "slot"),
    CONSTRAINT "submissions_slot_check" CHECK ("slot" IN (1, 2)),
    CONSTRAINT "submissions_state_check" CHECK (
        ("status" = 'RESERVED' AND "reservation_expires_at" IS NOT NULL AND "submitted_at" IS NULL)
        OR ("status" = 'SUBMITTED' AND "reservation_expires_at" IS NULL AND "submitted_at" IS NOT NULL)
    )
);

CREATE INDEX "submissions_round_id_status_idx" ON "submissions"("round_id", "status");

CREATE TABLE "submission_images" (
    "id" UUID PRIMARY KEY,
    "submission_id" UUID NOT NULL,
    "kind" "ImageKind" NOT NULL,
    "object_key" TEXT NOT NULL CONSTRAINT "submission_images_object_key_key" UNIQUE,
    "content_type" TEXT NOT NULL,
    "size_bytes" INTEGER NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    CONSTRAINT "submission_images_submission_id_fkey" FOREIGN KEY ("submission_id") REFERENCES "submissions"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "submission_images_submission_id_kind_key" UNIQUE ("submission_id", "kind"),
    CONSTRAINT "submission_images_size_check" CHECK ("size_bytes" > 0)
);

COMMIT;
