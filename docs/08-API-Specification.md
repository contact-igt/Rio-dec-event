# Proposed API contracts

> See [[20-Approval-Gates]] for approved scope and current status.

Proposed application routes under /api/v1; JSON unless file upload. Validate server-side. Standard error {code,message}; no private data in errors. Authenticated routes verify token and role.
| Method / route | Purpose |
|---|---|
| GET /competition | Public rules, active round |
| POST /verification/start | Rate-limited OTP request |
| POST /verification/confirm | Verify OTP, establish scoped session |
| POST /participants | Verified first-time registration |
| GET /me/allowance | Verified participant, current slots |
| POST /submissions/reserve | Reserve slot and signed upload targets |
| POST /submissions/:id/finalize | Verify objects, validate, save and confirm |
| GET /admin/submissions?round=&status=&cursor= | Protected paginated gallery |
| GET /admin/submissions/:id | Protected details and signed image URLs |
| GET /admin/rounds/:id/rankings | Ranked list and run progress |
| POST /admin/submissions/:id/reviews | Judge score/comments |
| POST /admin/rounds/:id/winners | Draft selection |
| POST /admin/rounds/:id/publish | Authorized approval and durable outbox |
| GET /results?round= | Public approved winners only |
| GET /certificates/download?token= | Scoped secure download |
| POST /admin/jobs/:id/retry | Authorized retry |

[[phases/Phase-03-Database-Storage|Phase 03]] owns database schema design, relationships, and private cloud storage setup. [[phases/Phase-04-Registration-Backend|Phase 04]] owns finalizing the registration API request and response schemas, implementing the registration backend, and integrating it with the landing page, database, storage, and OTP service. Each phase requires separate approval.

Use idempotency keys for finalize/publish and rate limits for verification. Never accept client-supplied score/role/round as authoritative.

The foundation exposes `GET /api/health` for liveness and `GET /api/ready` for a Prisma round trip. The separately approved local registration contract follows below.

## Implemented local participant endpoint

`POST /api/registrations` requires the configured local frontend Origin and JSON up to 8 KB. Send `fullName`, `relation`, numeric `age`, `whatsapp`, optional `email`, `locality`, `address`, `accepted: true` and `eligible: true`. Unknown keys are rejected. Required text is trimmed and NFC-normalized. Names/locality are limited to 120 characters, address to 500 and optional email to 254. Age must be a whole number of at least 18 within the PostgreSQL integer range. No competition age cap is applied. Ignore formatting separators, map unprefixed 10-digit Indian numbers to `+91`, accept an explicit international `+` number, and persist the normalized format. Number syntax is validated without claiming ownership or deliverability.

The server requires explicit consent and women-only eligibility self-attestation. It inserts the participant with a server-generated consent timestamp and a random public reference. A duplicate normalized WhatsApp number is resolved by the database unique constraint, also under concurrency.

| Status | Response |
|---|---|
| 201 | `{ "publicId": "RIO-<uuid>" }` after insertion |
| 400 / 413 / 415 | Generic invalid, oversized or unsupported request error |
| 403 | Origin mismatch |
| 409 | `ALREADY_REGISTERED`, without the existing ID or contact data |
| 422 | `INVALID_FIELDS` with field-level messages |
| 429 | `RATE_LIMITED` and `Retry-After` |
| 503 | `REGISTRATION_UNAVAILABLE`, without database details |

The route is mounted only with explicit local development opt-in. Activity is bounded by a per-process 30-attempts-per-minute limit. The route does not accept photos or grant identity or session access. The earlier `/api/v1` contracts are planning references.
