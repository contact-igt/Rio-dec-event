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

`POST /api/registrations` requires the configured local frontend Origin and JSON up to 8 KB. Send `fullName`, `relation`, numeric `age`, `whatsapp`, optional `email`, `locality`, `address`, `accepted: true` and `eligible: true`. Unknown keys are rejected. Required text is trimmed and NFC-normalized. Names/locality are limited to 120 characters, address to 500 and optional email to 254. Age must be a whole number from 18 through 60 inclusive. Ignore formatting separators, map unprefixed 10-digit Indian numbers to `+91`, accept an explicit international `+` number, and persist the normalized format. Number syntax is validated without claiming ownership or deliverability.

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

## Private Sydney photo test endpoints

These endpoints are available only in the isolated, authenticated development process when both private registration and private S3 uploads are enabled. Registration's JSON response is unchanged.

- `POST /api/private-photo-submissions/grants` accepts JSON `{ "publicId": "<synthetic-participant-reference>" }`. The operator bearer credential is required. The backend verifies the saved participant against the synthetic allowlist and returns a grant scoped to that participant, the configured round and the earlier of ten minutes or the operator deadline.
- `POST /api/private-photo-submissions` requires the operator bearer credential, the fixed private Origin, `X-RIO-Upload-Grant` and a version-4 UUID in `Idempotency-Key`. Send exactly one `kolam` and one `verification` file as multipart, with no other parts. Both photos must be decodable single-image JPEG or PNG files and no more than 5 MiB or 16 megapixels each. The request cap is 11 MiB. The backend re-encodes both photos and rejects outputs over 5 MiB.
- A complete entry returns HTTP 201 with a submission `publicId`. Replay the same request ID and same photo pair for HTTP 200 after finalization, or to retry an active reservation after a transient error. HTTP 409 reports a conflicting key, exact duplicate main photo, expired reservation, closed round or full weekly allowance. HTTP 413, 415 and 422 cover oversize, unsupported type and unreadable content. HTTP 503 leaves the reserved manifest available for retry or cleanup if a slot was reserved. An unfinalized entry does not count as a submitted competition entry.

## Controlled local website adapter endpoints

`backend/src/private-website-adapter.ts` binds only to `127.0.0.1` when `ENABLE_PRIVATE_WEBSITE_ADAPTER=true`, serves the static export, and enforces same-origin `Origin` and `Sec-Fetch-Site` checks with `Cache-Control: no-store` and no CORS headers. Operator credentials and upload grants remain exclusively server-side.

- `GET /api/private-test/status` returns `{ "enabled": true }` when the local adapter is active.
- `POST /api/private-test/registrations` forwards bounded JSON to `/api/registrations` with the server-side operator bearer token and upstream `Origin`, returning `201 { "publicId": "RIO-<uuid>" }` or sanitized `401`/`409`/`422`/`429`/`503` errors.
- `POST /api/private-test/submissions` validates `Idempotency-Key` (UUID v4) and multipart `publicId`, `kolam`, and `verification` parts (<= 5 MiB JPEG/PNG each, <= 11 MiB total), obtains a scoped `uploadGrant` server-side, and forwards the two photos to `/api/private-photo-submissions`, returning `201`/`200 { "publicId", "participantPublicId" }`.

## Isolated administration API

All paths below are relative to `/api/admin` on the dedicated Express entry point. The Next admin app proxies only these paths through a fixed loopback upstream. Responses are private and no-store. An expired or missing session yields `401 AUTH_REQUIRED`; invalid list queries yield `400 INVALID_QUERY`; missing or incomplete entries yield `404 NOT_FOUND`. Unavailable storage or database access returns a generic 503. Server-generated internal IDs and raw photo object keys are omitted from record JSON.

| Method and path | Contract |
|---|---|
| POST `/auth/login` | JSON email and password, exact Origin. Returns email and Admin role and sets an opaque session cookie. Invalid credentials return 401, throttle returns 429 |
| POST `/auth/logout` | Exact Origin. Revokes the session and clears the cookie. Returns 204 |
| GET `/auth/me` | Current account email and role |
| GET `/dashboard` | Counts, rounds and five recent completed entries. Review counts unavailable until supported |
| GET `/participants` | Bounded `page`, `limit` (maximum 30) and `q` for name, participant reference or WhatsApp search |
| GET `/participants/:id` | Registration details, consent and paginated completed history |
| GET `/rounds` | Stored round dates, status and completed counts |
| GET `/submissions` | Completed-only list with pagination, optional round number and search, and newest/oldest order |
| GET `/submissions/:id` | Completed entry, linked participant, round, slot, submitted timestamp and available image kinds |
| GET `/submissions/:id/images/:kind` | Protected 302 for the matched main or verification image using a 60-second Sydney S3 GET URL. No signing for reserved entries |

Images are lazy-loaded. On an image error, the browser requests a newly authorized redirect once and offers a manual retry if it still fails. Scoring, publishing and winner mutation endpoints are gated.


## 2026-12-04 — Protected members flow

The exact-origin website adapter opts in with `RIO_PRIVATE_WEBSITE_PARTICIPANT_WORKFLOW=true`. Its `POST /api/private-test/member-status` takes `whatsapp` and optional `returningCode`. Without proof an existing fictional mobile gets only its existence and a null chance count. New fictional mobiles get two chances in the open week. Verified participants get the matching public reference and `remaining`. First registration additionally returns a private returning code. A photo request requires that proof and matching mobile. The underlying upload grant binds the participant and round and expires after at most ten minutes. Successful uploads return the entry reference, week and authoritative remaining count. Status and submissions fail closed when there's no unique active allowlisted week. The protected admin participant detail includes `weeks` with completed counts and remaining chances for the active week. Admin `/rounds` returns `currentRound` for the gallery default. No schema or migration change.


## 2026-12-04 — Private Indian mobile opt-in

`RIO_PRIVATE_DEMO_INDIAN_MOBILES=true` is limited to the isolated manual members service that already requires the private photo workflow, the operator token and the round allowlist. Its companion loopback adapter uses `RIO_PRIVATE_WEBSITE_INDIAN_MOBILES=true` with the existing participant workflow flag. It advertises `indianMobiles: true` to the private export. An Indian mobile is accepted with or without +91 and normalized to +91 plus ten digits starting with 6–9. Lookup, registration, returning-code verification and photo grants use the canonical mobile consistently. Existing fictional records and historical photo paths are retained. Earlier time-limited fictional test profiles keep their own prior restrictions. The demo checks format and returning-code possession. It does not verify current ownership of a mobile number.


## 2026-12-05 — Hosted admin API proxy

The production Vercel server uses a configured HTTPS gateway and supplies its own bearer credential to the Sydney admin API. The backend checks it before parsing any request or evaluating the admin session. Sign-in and logout additionally require the exact approved Vercel Origin. The browser receives its existing host-only Secure HttpOnly SameSite Strict session cookie. The proxy still allowlists admin routes, never follows upstream redirects with credentials, and permits only the approved Sydney S3 image transparently through the existing short-lived redirect.

## 2026-12-05 — Participant registration identifiers

The existing participant `publicId` response field now contains a sequential registration ID, such as `RIO001` or `RIO1000`. The participant details and search endpoints use this same value. A submission's `publicId` is still a separate reference. The returning flow requires the existing normalized WhatsApp and signed private code. Valid legacy codes map the old private reference to the current registration ID after verification. A sequential ID on its own grants no access.

## 2026-12-05 — Short submissions and protected judging API

The same upload, gallery, dashboard and history responses add `submissionId` for the display reference derived from participant registration ID, round number and the saved slot. The existing `publicId` remains a stable submission identifier for retries and old links. Lookup and signed image routes accept both forms. The registration and returning-proof validations are unchanged.

The existing gateway adds `POST /auth/judge-login`, administrator-only `GET/POST /judges`, `POST /judges/:id`, and `GET/POST /judging/weeks/:week`. `GET /judging/entries/:reference` returns full scoring details to administrators and only the judge's own score to assigned judges. `POST /judging/entries/:reference` is judge-only, verifies assignment, validates marks, compares an optimistic version and appends a draft or finalized snapshot in the same transaction. Judge gallery reads support reviewed/pending filters and show only assigned round data. Contacts, addresses and relation names are omitted at the API.


## 2026-12-07 -- Weekly results and participant updates

Admin GET /api/admin/results/:week reads exact finalized rankings and provisional counts. Admin POST on the same path saves, approves or publishes a versioned selection. Public GET /api/event/winners returns only published week, place and registration ID. The private website POST endpoints /api/private-test/updates and /api/private-test/certificate require the existing tester and same-origin protections plus the participant's normalized mobile and signed returning code. The certificate is available only under the configured policy for a published week.
