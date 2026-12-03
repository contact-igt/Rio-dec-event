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

At the 2026-12-03 preparation checkpoint, the user reported 17 tests passed and one skipped on EC2 at `d41262851f24695fd02e68cacffbc61f6694f680`. Read-only EC2 probes separately confirmed health and readiness HTTP 200, port 4000 registration HTTP 404, and no listener on port 4001. The cloud registration matrix remains pending.

During the 07:15–07:45 UTC window, the owner verified restricted SSH forwarding and HTTP 401 for an unauthorized private registration request, then stopped the private backend. Follow-up confirmed the scheduled SSH cleanup succeeded, port 4000 remained active with PID 12827, and the TLS-verified RDS check found zero synthetic fixture rows and a disabled temporary login. The authenticated persistence, duplicate and validation cases remain pending.

### Sydney authenticated registration results

On 2026-12-03 in the approved 08:00–08:30 UTC window, the operator connected through the restricted SSH tunnel and tested the isolated private backend against RDS.

| Check | Actual result |
|---|---|
| Missing required name and age below eligibility minimum | HTTP 422 with both field errors |
| Valid first fixture | HTTP 201 with a public participant reference |
| First fixture resubmitted with alternate WhatsApp formatting | HTTP 409 `ALREADY_REGISTERED` |
| Concurrent requests for the second normalized WhatsApp number | One HTTP 201 and one HTTP 409 |
| DBA readback over verified TLS | Two exact fixture rows matched the returned public IDs, normalized numbers, other fixture fields, timestamps and consent |
| Scoped cleanup | Two exact rows deleted, zero remaining, temporary RDS role removed, test credentials cleared and operator SSH access revoked |
| Isolation | Private service stopped and flag false after testing. Port 4000 stayed on PID 12827. The prior HTTP 401 check was not repeated |

These results establish the private registration milestone. Further upload and website form acceptance cases are planned in [[15-Deployment-Plan]].

### Private photo backend verification

On 2026-12-03, all 21 backend tests passed with PostgreSQL 17 enabled through `RIO_PRIVATE_TEST_PG_BIN`. The new HTTP and database checks used disposable PostgreSQL, a scoped photo role, in-memory S3 behavior and non-sensitive generated color tiles. Coverage included missing photos, content-type mismatch, truncated and oversized images, rejection without a valid grant, both stored metadata records, exact duplicate main images, concurrent slot limits and allowance in the next round. A simulated S3 failure left a durable reservation, an exact retry finalized it, and failed cleanup retained the manifest until deletion succeeded. The SDK tests verified bucket owner, encryption, checksums, conditional writes and rejection of versioned storage.

Prisma validation, backend TypeScript and build passed. The production dependency audit reported zero vulnerabilities. The read-only EC2 IAM check verified the role via IMDSv2, but bucket versioning and Block Public Access reads were denied. Live S3 writes, RDS photo metadata and website form acceptance remain pending cloud approval and setup.

### Sydney photo cloud test preparation

On 2026-12-03, the checksum-verified release candidate passed Prisma validation, TypeScript and the production build on EC2. The EC2 unit suite passed 19 tests and skipped the disposable PostgreSQL test. The same archive passed all 21 tests locally with PostgreSQL 17. A separate EC2 check confirmed port 4001 had no listener and the port 4000 service remained active on PID 12827. The EC2 instance role still received `AccessDenied` on both bucket configuration reads. Actual S3 writes and RDS photo persistence, weekly limits and cleanup remain unverified in AWS. See the live acceptance matrix and teardown order in [[15-Deployment-Plan]].

After the owner added the versioning-read policy, the EC2 probe passed versioning read, conditional PUT, checksum validation, HEAD, byte-for-byte GET, anonymous denial and exact-object DELETE. Owner confirmation is needed for the post-delete HEAD 403. The live photo API, RDS metadata persistence and data teardown have their own acceptance checks. The masked DBA preflight returned verified TLS and zero rows and collisions before the confirmed window.

The 09:00–09:30 UTC window closed early when the 09:15 activation cutoff passed. The API runner did not start the photo service or send test requests. Live photo submissions, linked RDS metadata, weekly limits and application recovery still require a fresh window. The restricted SSH key and local tunnel were removed, both EC2 credential files were empty after teardown, and the port 4000 service remained on PID 12827.

### Sydney private photo API acceptance — 10:10–10:40 UTC window

| Check | Verified result |
|---|---|
| Restricted access and registration | Restricted operator SSH authentication passed. An unauthenticated upload returned HTTP 401 and both synthetic participant inserts returned HTTP 201 |
| Required photos and content validation | Missing verification photo returned HTTP 400 `TWO_PHOTOS_REQUIRED`. A non-image declared as PNG returned HTTP 415 `PHOTO_TYPE_UNSUPPORTED` |
| Completed entries and idempotency | Two valid pairs returned HTTP 201. Repeating the first with its original key returned HTTP 200 and the same submission reference |
| Weekly limit | A third valid pair for the same participant and round returned HTTP 409 `WEEKLY_LIMIT_REACHED` |
| RDS and S3 | The TLS-verified DBA readback found two `SUBMITTED` records in slots 1 and 2. Each had a main and verification image. Four exact object keys matched RDS MIME types, byte counts and checksums in their keys. Each S3 object used SSE-S3 |
| Interrupted upload recovery | Staged one real S3 photo against a two-key synthetic reservation. After expiry the worker removed the RDS reservation and both image manifests. The same-role HEAD for the previously readable object changed to HTTP 403. The role lacks bucket listing, so use the owner console for an independent absence check |
| Scoped teardown and isolation | S3 accepted exact DELETE for all four finalized keys. The final TLS-verified DBA query found zero rows in all four application tables, zero fixture and round collisions and no temporary role. The key, private service and credentials were removed and the tunnel closed. Port 4000 stayed on PID 12827 and its health and readiness endpoints passed |

### Controlled local website integration verification

On 2026-12-03, after implementing `backend/src/private-website-adapter.ts` and updating `frontend/app/registration.tsx`, local verification passed:

- **Backend suite (`npm.cmd test` with `RIO_PRIVATE_TEST_PG_BIN` set to PostgreSQL 17):** All 24 tests passed (0 failed, 0 skipped), including 3 new adapter test suites covering fail-closed config validation, same-origin/CSRF enforcement, token secrecy, 503 failure + safe retry with preserved `Idempotency-Key`, duplicate/invalid error mappings, and full disposable PostgreSQL 17 persistence.
- **Builds and static checks:** Backend `prisma:validate`, `typecheck`, and `build` passed; frontend `eslint -- --max-warnings 0`, `typecheck`, public `next build` and private-opt-in `next build` (`NEXT_PUBLIC_ENABLE_PRIVATE_TEST_FORM=true`) passed.
- **Playwright browser verification (Chromium):** Verified desktop (`1440x900`) and mobile (`390x844`) layouts with zero overflow, client-side JPEG/PNG and corrupt-image checks, zero leaked tokens or browser `Authorization` headers, registration confirmation (`Participant ID`) followed by simulated `503` upload failure and retry with the same `Idempotency-Key` without duplicate registration, server `422 PHOTO_INVALID` followed by photo replacement and key rotation retry, `409 ALREADY_REGISTERED` feedback, focused final confirmation showing both `Participant ID` and `Submission ID`, and confirmed the rebuilt public static export keeps submissions disabled with zero API calls.

### Protected flexible demo mode verification

On 2026-12-03, after adding `RIO_PRIVATE_DEMO_FLEXIBLE_SYNTHETIC` to `backend/src/private-registration-server.ts`, all **26 backend tests** passed (`npm.cmd test` with PostgreSQL 17 enabled, 0 failed, 0 skipped), plus `prisma:validate`, `typecheck`, `build`, and Chromium Playwright E2E with varied fictional participant details (`Ananya Krishnan Demo`, `+12025550155`, custom relation/age/email/locality/address). Verified config fail-closed checks, acceptance of varied details inside `+12025550100–+12025550199`, rejection of non-fictional numbers (`422 SYNTHETIC_FIXTURE_REQUIRED`), underage rejection (`422`), duplicate prevention (`409`), and 2-per-week slot limits (`409 WEEKLY_LIMIT_REACHED`).

### Manual end-to-end website cloud demonstration (2026-12-03 11:55–12:55 UTC)

| Check | Verified outcome |
|---|---|
| Manual website submission | User filled fictional participant details (`+12025550100–+12025550199`) and two sample photos at `http://127.0.0.1:4300/#registration` and received both `Participant ID` and `Submission ID` confirmations |
| RDS & S3 console inspection | User verified the saved participant, submission, and image metadata records in pgAdmin (`rio_kolam`) and both encrypted objects in the AWS S3 console (`rio-kolam-submissions-dev-sydney`) |
| Scoped cleanup & baseline isolation | `DBA_CLEANUP_SUCCESS` confirmed exact-ID deletion of S3 objects and RDS rows, removal of `rio_private_photo_test`, and `0` rows across all four application tables. Local adapter/tunnel and EC2 private unit/SSH/credentials closed; port `4000` health (`200`), readiness (`200`), and registration (`404`) unchanged on PID `12827`; public `frontend/out` rebuilt with submissions disabled |
