# Proposed database schema

> See [[20-Approval-Gates]] for approved scope and current status.

The first four tables are verified on local PostgreSQL after the initial migration. Later entities are planning drafts. Core primary keys use UUIDs, timestamps represent UTC instants, and competition round boundaries are interpreted in Asia/Kolkata. Public IDs are separate from internal IDs.
| Table | Main fields / constraints |
|---|---|
| participants | id PK, public_id unique, normalized whatsapp unique, name, relation_name, age ≥18, email nullable, locality, address, consent_at, created_at, updated_at |
| rounds | id PK, number unique and positive, opens_at, closes_at, status, created_at, updated_at |
| submissions | id PK, public_id unique, participant_id FK, round_id FK, slot (1 or 2), status, reservation_expires_at nullable, submitted_at nullable, created_at, updated_at, unique(participant_id, round_id, slot), index(round_id, status) |
| submission_images | id PK, submission_id FK, kind MAIN/VERIFICATION, object_key unique, content_type, size_bytes, created_at, updated_at, unique(submission_id, kind) |
| screenings | id, image_id FK, provider, suspicion_score nullable, status, reason, checked_at |
| evaluations | id, submission_id FK, model, rubric_version, score, comments, status, run_id; unique(submission_id,run_id) |
| ranking_runs | id, round_id FK, status, started_at, completed_at, rubric_version |
| rankings | run_id FK, submission_id FK, rank, score, recommended; unique(run_id,submission_id) |
| staff_roles | auth_user_id, role ADMIN/JUDGE |
| judge_reviews | submission_id FK, judge_id, score, comments, timestamp |
| winners | round_id FK, submission_id FK, prize, approved_by, published_at; unique(round_id,prize) subject to prize policy |
| certificates | id, round_id, participant_id, winner_id nullable, type, template_version, object_key, status, unique issuance key |
| notifications | id, recipient_ref, channel, event_key unique, status, provider_message_id, attempts |
| outbox_jobs | id, event_key unique, payload_ref, status, attempts |
| audit_logs | actor, action, target, timestamp, safe metadata |
Allocate entry slot transactionally, count only finalized entries or active reservations per approved policy; expire abandoned reservations. Handle concurrent submissions and idempotent retries. Validate each manual criterion and a total from 0 to 100. Index round/status, participant/round, hashes and job status. No raw OTP or API secrets. Define retention and deletion with client.
```mermaid
erDiagram
 PARTICIPANT ||--o{ SUBMISSION : submits
 ROUND ||--o{ SUBMISSION : contains
 SUBMISSION ||--|{ IMAGE : includes
 IMAGE ||--o{ SCREENING : receives
 SUBMISSION ||--o{ EVALUATION : receives
 ROUND ||--o{ RANKING_RUN : has
 RANKING_RUN ||--o{ RANKING : contains
 SUBMISSION ||--o{ RANKING : ranked
 SUBMISSION ||--o{ JUDGE_REVIEW : reviewed
 SUBMISSION ||--o| WINNER : selected
 PARTICIPANT ||--o{ CERTIFICATE : receives
```

The local catalog matches the 37 application columns, types, nullability and defaults in the Prisma schema and initial SQL, with four UUID primary keys, seven unique constraints, three foreign keys, seven check constraints and 12 valid indexes. The foreign keys use `ON DELETE RESTRICT` and `ON UPDATE CASCADE`. Three enums retain their declared label order. Prisma owns the separate `_prisma_migrations` ledger, whose metadata is visible to the runtime but whose rows are restricted. See [[phases/Phase-03-Database-Storage]].

The applied SQL checks age, normalized WhatsApp syntax, positive round number, ordered round boundaries, valid entry slots, reservation/finalization timestamps, and positive image sizes. Hashes and quality fields belong to separately approved validation work. A unique picture type allows at most one of each type. Phase 04 must require both before finalizing an entry. Prisma supplies UUID and update timestamp values for writes.

## 2026-12-05 — Sequential participant registration IDs

Migration `20261205000000_participant_registration_ids` keeps `participants.id` as the UUID primary key and all submission and image relationships unchanged. It backfills `public_id` in registration timestamp order, breaking ties by UUID. Each former value is kept in the unique nullable `legacy_public_id` column for returning-code verification. Submission references and S3 keys stay as stored. An owned PostgreSQL bigint sequence and the existing unique constraint allocate concurrency-safe IDs with at least three digits. Failed or rolled-back writes can leave gaps.

The migration grants sequence `USAGE` to known existing registration writers that already have participant insert access, and legacy-column `SELECT` only to the private photo writers. A writer provisioned later needs those grants as applicable. Read-only admin accounts need no new permissions.

## 2026-12-05 — Judging persistence

Migration `20261205010000_judging` adds `judges`, `judging_weeks`, `judging_assignments`, `judge_scores` and append-only `judge_score_revisions`. Each judge has an individual salted scrypt verifier and session revision number. The unique entry/judge pair guards against duplicate scores. A PostgreSQL trigger rejects changes to finalized scores. A transaction locks each required roster before recording the first draft. The dedicated judging connection has narrowly scoped grants in `backend/deploy/judging-grants.sql`; the existing admin reader requires no new privileges.


## 2026-12-07 -- Weighted scoring precision review

The requested raw criterion marks are integers from 0 to 100 in tenths of a mark. Multiply each raw integer by its weight percentage and sum the products to obtain an exact integer in thousandths of the final ten-point score. For example, 0.1 at 25% contributes 0.025 out of 10, or 0.25 in the current hundred-point storage units. Both score tables currently require whole-number totals.

Proposed migration, pending approval: widen only `judge_scores.total` and `judge_score_revisions.total` to `NUMERIC(5,2)` in the existing 0-100 units, retaining the range checks, current values, revision history and finalization protections. Use a new migration and retain the applied migration unchanged. Distinguish new raw criterion tenths from legacy weighted integers with a version marker in the existing JSONB marks. Legacy 63 continues to mean 6.3/10. Legacy finalized scores and revisions require no backfill. Legacy drafts whose derived raw marks fall between tenths must preserve their saved values until the judge explicitly re-enters them. Do not silently round them on resave. Keep exact arithmetic for ranking, with integer products and exact sum/count comparisons before display formatting.


## 2026-12-07 -- Weighted score storage implemented locally

The approved migration widens both judge total columns to NUMERIC(5,2), keeping the 0-100 storage units and checks. Existing rows and revisions require no data backfill. The weighted-tenths-v1 marks JSON records all five criterion values as integer tenths or explicit null for a missing draft mark. The score API computes the total from the integer products. Finalized legacy rows remain readable and immutable. Only the local database has been migrated.
