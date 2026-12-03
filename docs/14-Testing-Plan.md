# Testing plan

> See [[20-Approval-Gates]] for approved scope and current status.

Unit: minimum age boundary 17/18; upper-bound tests only if the proposed cap is approved; field validation; round boundary; image invalid/oversized/blurred; scoring range; ranking tie policy.
Integration: first and repeat verified submission; two allowed, third blocked; concurrent requests cannot exceed two; next round independent; upload failure no false success; retries no duplicate entries; admin auth and role denial; private URL expiry; week gallery filter; AI failure and retry; complete run ranking; winner override outside shortlist; publication idempotency; PDF correct name/template (including Tamil); notification failure retry without duplicates.
Security: unauthorized object/participant access, OTP abuse, malicious file, secrets, public PII. Load test agreed peak concurrent uploads, gallery pagination and weekly worker throughput. POC metrics in [[10-AI-Integration]]. Test backup restore, staging end-to-end, mobile browsers. Record actual evidence, not assumed pass.

## Phase 02 and permanent quality checks
Run lint, TypeScript, and a production build. In a browser, verify desktop, tablet, and mobile layout, hero artwork and closing form placement, keyboard and focus behavior, navigation, labels, contrast, validation, local selection/preview/removal/replacement, repeat entry, FAQ, winner tabs and empty states, placeholders, missing assets, broken links, and overflow. Verify that data and photos stay local and submission cannot take place. Check licensed images and verified brand values. Log the actual commands, results and any checks unavailable. Apply the relevant code quality, accessibility, and scope checks to each later approved phase.

Phase 03 checks installation, TypeScript, build, health, readiness without credentials, Prisma validation and generation, ignore rules, and frontend file integrity. Verify live connectivity only after secure role setup. Review migration SQL before applying it.

After the initial local migration, compare the PostgreSQL catalog against Prisma and SQL inside a read-only transaction. Verify valid indexes and constraints, explicit runtime permissions, and HTTP liveness and readiness. Check the ledger under its owner without granting the runtime access. For AWS staging, verify certificate and hostname checks, role separation, denial of public/unauthorized S3 reads, and recovery from backups before production approval.

Phase 04 local participant checks cover the saved row, optional email, eligibility and consent, duplicate races, malformed requests, backend and database outage, browser loading and mobile layout, and disabled production submission. See [[21-Development-Log]] for evidence.

## Phase 04 manual test result

| Date | Test | Verified outcome | Result |
|---|---|---|---|
| 2026-12-02 | Manual end-to-end first-time registration from the local frontend | The user confirmed successful submission and verified the saved row in PostgreSQL's `public.participants` table using pgAdmin. | Passed |
| 2026-12-02 | Registration success confirmation correction | Real HTTP 201 responses at 1440 and 390 px showed the exact returned ID in the focused confirmation. PostgreSQL contained the two corresponding synthetic rows. At 320 px the ID wrapped without overflow. A repeated submit event produced one POST. After reload, retrying the same number returned 409 and showed no success panel. Production frontend and backend remained disabled. | Passed |

## Sydney infrastructure verification

The user reported EC2 health 3/3, restored SSH, a backend build and six regression passes at the initial infrastructure revision. Both RDS role logins passed over TLS. The user reported PostgreSQL and OpenSSL verification, Prisma rejection without the configured CA and success with the Sydney CA, applied migration, four empty application tables, and runtime denial of DDL and ledger reads. Role-based S3 connectivity was previously verified. See [[15-Deployment-Plan]].

## Local registration configuration regression

Run `npm.cmd test` from `backend`. The tests inspect the installed PostgreSQL driver's resolved parameters without opening a connection. They cover valid local addresses and ports, encoded credentials, URL target and session overrides, conflicting environment defaults, and explicit rejection of alternate routing and replication variables. See [[21-Development-Log]] for pre-commit checks.

Sydney Phase 1 adds seven tests. OpenSSL generates temporary TLS fixtures that exercise the trusted CA, wrong CA and wrong hostname paths on loopback. Tests also assert the effective PostgreSQL target, rejected environment overrides, registration 404 and stubbed readiness. Use OpenSSL from PATH, the standard Git for Windows installation, or an explicit `OPENSSL_BIN`. All 13 tests passed locally.

On 2026-12-03, the user confirmed the EC2 build and all 13 tests passed at `fb1b16a2bda2624a63b502a23635182336565b02`. The running service listened only on `127.0.0.1:4000`. `GET /api/health` returned `{"status":"ok"}`, `GET /api/ready` returned `{"status":"ready"}` against RDS, and `POST /api/registrations` returned HTTP 404. The separate private registration test and the public backend, frontend and S3 integration tests remain pending approval.

## Proposed Sydney private registration acceptance

Cloud testing is pending approval and execution. Follow the access and cleanup steps in [[15-Deployment-Plan]]. Use only prechecked synthetic fixtures. Run the positive and validation cases with the authorized tunnel, token and fixed private Origin. Use a fresh fictional number for the concurrent test. The test service exposes no database verification route.

| Case | Expected result |
|---|---|
| Test unit stopped or SSH access outside the approved operator path | No test response. An approved operator can forward only to port 4001. |
| Missing or invalid bearer token, including a request with malformed JSON | HTTP 401 before parsing or database access. With a valid token and wrong Origin, HTTP 403. |
| Approved UTC deadline reached | HTTP 401 at and after the deadline, including for a valid token and malformed body. A request that crosses the deadline during parsing cannot write. Starting or restarting with an elapsed, missing or malformed deadline fails closed. |
| Valid registration without optional email | HTTP 201 with only `publicId`. DBA verifies exactly one row, the normalized WhatsApp match, email NULL, expected synthetic values and recorded consent/creation times. |
| Retry with alternate spacing or punctuation for the same WhatsApp | HTTP 409 `ALREADY_REGISTERED`. The original row and public ID are preserved. |
| Two concurrent valid requests with the same fresh WhatsApp | One HTTP 201 and one HTTP 409. DBA verifies one row. |
| Omit each required input in turn, submit age under 18 or noninteger, malformed WhatsApp or email, blank/overlong text, or false consent/eligibility | HTTP 422 `INVALID_FIELDS` with appropriate keys. No insert. Repeat with a syntactically valid but unapproved fixture and confirm rejection before persistence. |
| Unknown fields, malformed JSON, incorrect content type or body over 8 KB | HTTP 400, 415 or 413 as appropriate. No insert. |
| Port 4000 before, during and after the test window | Health and readiness HTTP 200 and registration HTTP 404. |
| After DBA cleanup and access revocation | No fixture rows, no test listener, no remaining test credentials or grants. |

Record the status code and redacted row counts per case. Keep fixture values, IDs and timestamps needed for cleanup in the protected run manifest for the approved retention period.

### Local implementation verification

From `backend`, set `RIO_PRIVATE_TEST_PG_BIN` to the PostgreSQL 17 binary directory and run `npm.cmd test`. The integration test starts a newly initialized disposable PostgreSQL cluster on an ephemeral loopback port. It uses the initial SQL on that temporary database and exercises the real Express router and Prisma adapter. Without the binary directory setting, the PostgreSQL test is skipped. The local project database and the Sydney RDS database are outside the test.

On 2026-12-03, all 17 backend tests passed with the PostgreSQL test enabled. The test confirmed HTTP 201 and readback, normalized and concurrent duplicate 409s, field validation, column-restricted SELECT/INSERT and denial of unauthorized reads, UPDATE, DELETE and schema CREATE. The remaining tests verified missing or invalid operator credentials, invalid settings and TLS, body bounds, fixture boundaries, and isolation from the health-only app. Prisma validation, TypeScript check and production build passed. The compiled private entry point exited with status 1 without its opt-in configuration.

After the P2 expiry fix, all 18 backend tests passed. Coverage includes missing, malformed, elapsed and exact-deadline startup values, valid access immediately before expiry, rejection at and after expiry, and no database write when parsing crosses the deadline.
