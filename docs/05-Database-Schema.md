# Proposed database schema

> Planning reference only. Future requirements and technical designs are not implementation approval. See [[20-Approval-Gates]]. Only landing page UI is currently authorized.

Design draft; review before migrations. UUID primary keys, timestamps UTC, round boundaries configured in Asia/Kolkata. Public IDs separate from internal IDs.
| Table | Main fields / constraints |
|---|---|
| participants | id, public_id unique, normalized_verified_phone unique (internal contact identifier; verification method pending), name, relation_name, age, whatsapp, email nullable, locality, address, consent_at |
| rounds | id, number unique, opens_at, closes_at, status |
| submissions | id, public_id unique, participant_id FK, round_id FK, slot (1 or 2), status, submitted_at; unique(participant_id,round_id,slot) |
| submission_images | id, submission_id FK, kind MAIN/VERIFICATION, private_object_key, sha256, perceptual_hash, size, quality_status; unique(submission_id,kind) |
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
Allocate entry slot transactionally, count only finalized entries or active reservations per approved policy; expire abandoned reservations. Handle concurrent submissions and idempotent retries. Validate score 0–10. Index round/status, participant/round, hashes and job status. No raw OTP or API secrets. Define retention and deletion with client.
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
