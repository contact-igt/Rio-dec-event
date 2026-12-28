# Current project progress

## 2026-12-22 — Meta Pixel explicit consent gating & Lead event

Status: Implemented — Awaiting Review. Replaced the unconditional Meta Pixel `<Script>`/`<noscript>` in `frontend/app/layout.tsx` with explicit opt-in ad-measurement consent (`rio-ad-consent-v1`) via `frontend/lib/meta-pixel.ts` and `frontend/app/meta-pixel.tsx`, keeping Clarity's `rio-analytics-consent-v1` separate (since its wording only covers homepage Clarity analytics). Added same-tab homepage consent sequencing (`rio-analytics-consent-updated` in `frontend/app/clarity-consent.tsx` + `shouldShowAdConsentBanner`) without overlapping or auto-granting, plus a persistent `Ad consent settings` button (`choice !== undefined`) supporting same-tab withdrawal (`fbq("consent", "revoke")`) and re-consent (`fbq("consent", "grant")`) while preserving the loaded Pixel instance and preventing duplicate `init`, `PageView`, or `Lead` calls without reloading an active registration form. Updated `frontend/app/registration.tsx` to use `createLeadTracker()`. Added tests in `frontend/test/meta-pixel.test.mjs`. Frontend `lint`, `typecheck`, `build`, `node --test frontend/test/*.mjs` (17 passed, 0 failed), and `git diff --check` all succeeded. Nothing committed, pushed, or deployed.

## 2026-12-22 — Hotfix: permission-safe `judgeReadScope` & sanitized 503 logging

Status: Implemented — Awaiting Review. Removed the `round: { competitionId }` Prisma relation filter from `judgeReadScope` in `backend/src/judging.ts` so the restricted `rio_official_judging_writer` role only queries `public.judging_assignments` and `submissions`/`judge_scores`/`weekly_score_revisions`, while `options.db` (`rio_official_admin_reader`) validates assigned `roundIds` against `competitionId`. Updated `backend/src/admin-server.ts` and `backend/src/competition-history.ts` to pass `options.db` to `judgeReadScope`, and added sanitized `503` error logging (`status=503 path=... name=... code=...`) in `admin-server.ts` `handleError` without changing the `503 ADMIN_UNAVAILABLE` response or leaking secrets/PII. Backend `typecheck`, `build`, `npm test` (72 passed, 0 failed, 3 skipped), Admin `lint`/`typecheck`/`build`/`node --test test/*.mjs` (5 passed, 0 failed), and `git diff --check` all succeeded. Nothing committed, pushed, or deployed.

## 2026-12-22 — Weekly Judging / Scoring page performance optimization

Status: Implemented — Awaiting Review. Scoped `judgeReadScope` in `backend/src/judging.ts` to server-validated `response.locals.competitionId` and the judge's assigned `roundIds` (skipping the `finalized` scan when unassigned, and removing unscoped full-table `DISTINCT ON` scans). Updated `GET /api/admin/submissions` and `GET /api/admin/participants` in `backend/src/admin-read.ts` to run `count` and `findMany` in parallel (`Promise.all`) and return `reviewCounts: { reviewed, pending }` for judges in a single request. Updated `admin/components/submission-gallery.tsx` and `admin/lib/api.ts` to remove the two extra `limit=1` counter requests and unblock `/submissions` when `weeklyScoring` or `selectedWeek` is known. Backend `typecheck`, `build`, `npm test` (71 passed, 0 failed, 3 skipped) and Admin `lint`, `typecheck`, `build`, `node --test test/*.mjs` (5 passed, 0 failed) all succeeded. Nothing committed, pushed, or deployed.

## 2026-12-21 — Judge Panel image enlargement optimization (`variant=view`)

Status: Implemented — Awaiting Review. Added `variant=view` (2048px WebP, `quality: 82`, `<= 768 KB`, 32-entry in-memory LRU cache, request deduplication, 50 MP / 20 MiB limits, `Cache-Control: private, no-store`, and `503 IMAGE_PREVIEW_UNAVAILABLE` without silent original fallback) in `backend/src/admin-images.ts` and `backend/src/admin-read.ts`. Updated `admin/app/api/admin/[...path]/route.ts` to forward `variant=view` and `admin/components/live.tsx` + `admin/app/globals.css` to load `variant=view` on Enlarge with loading/error/retry states, Fit / Zoom 2× controls, and an explicit "View Original (Full Resolution)" link. Backend `typecheck`, `build`, and `npm test` (69 passed, 0 failed, 3 skipped) passed. Admin `lint`/`typecheck`/`build` could not run locally because `admin/node_modules` is not installed (4 of 5 `admin/test/*.mjs` pure-Node tests passed; `standalone.test.mjs` requires Next.js install). Nothing committed, pushed, or deployed.

## 2026-12-21 — Byte-for-byte original photo preservation & 50 MP support

Status: Implemented — Awaiting Review. Updated `backend/src/private-photo-routes.ts`, `backend/src/photo-upload-limits.ts`, `backend/src/person-photo.ts`, and `backend/src/admin-images.ts` to preserve uploaded JPEG/PNG files byte-for-byte in S3 (including EXIF metadata) without re-encoding, raise the centralized participant photo pixel ceiling to `50_000_000` (50 MP, supporting 7008×4672 / 32.74 MP), apply `.rotate()` in EXIF-aware perceptual hashing, person detection, and admin previews, and raise admin preview caps (`20 MiB` input, `8000ms` S3 fetch and queue wait) while keeping presigned full-resolution access and 16 MP sponsor logo limits unchanged. Added tests in `backend/test/original-photo-preservation.test.mjs`. Backend `npm run typecheck`, `npm run build`, and `npm test` (64 passed, 0 failed, 3 skipped requiring `RIO_PRIVATE_TEST_PG_BIN`) succeeded. Nothing committed, pushed, or deployed.

## 2026-12-21 — Photo upload UI polish

Status: Implemented — Awaiting Review. Improved the two-photo upload experience in `frontend/app/registration.tsx` and `frontend/app/globals.css` while preserving the dynamic backend-advertised `maximumPhotoBytes` (5 MiB default, 20 MiB when advertised), validation rules, and returning-code workflow. Added selected file size display in MB, clearer Change/Remove Photo controls with 44px mobile touch targets, framed image previews, specific unsupported-format/oversized error messages, and an indeterminate upload status bar (without invented percentages) with `prefers-reduced-motion` support. Frontend `lint`, `typecheck`, `build`, and `node --test frontend/test/*.mjs` (12 passed) all succeeded. Nothing committed, pushed, or deployed.

## 2026-12-21 — Configurable 20 MiB photo upload limit

Status: Implemented — Awaiting Review. Replaced the 50 MiB ceiling with a validated 5 MiB (default) / 20 MiB (`RIO_PHOTO_LIMIT_MB=20`) limit across `backend/src/photo-upload-limits.ts`, `backend/src/private-website-adapter.ts`, `backend/src/private-registration-server.ts`, `backend/src/private-photo-storage.ts`, and `frontend/app/registration.tsx`. Disabled/rejected `RIO_LARGE_PHOTO_GATEWAY_READY=true` so 50 MiB cannot be accidentally enabled, increased browser/adapter/backend/S3 `PutObject` timeouts for two 20 MiB photos (41 MiB multipart limit), and added unit tests in `backend/test/private-website-adapter.test.mjs`. Backend `npm run typecheck`, `npm run build`, `npm test` (58 passed, 0 failed, 3 PostgreSQL-17 skipped) and frontend `npm run lint`, `npm run typecheck`, `npm run build`, `node --test frontend/test/*.mjs` (12 passed) all succeeded. Nothing committed, pushed, or deployed.

## 2026-12-19 — Local registration photo limit

Status: Implemented — Awaiting Review. Per the user's request, the registration form and private upload path now accept photos up to 50 MiB each and show the correct bilingual size error. The multipart limit allows two files plus overhead (101 MiB). The existing 5 MiB hosted default remains in force unless its gateway readiness gate is enabled. Files: `frontend/app/registration.tsx`, `frontend/app/registration-copy.tsx`, and `backend/src/photo-upload-limits.ts`. Frontend lint, typecheck and production build passed. Backend typecheck/build could not run because this checkout has no installed Prisma CLI (`prisma` not recognized). The user subsequently authorized pushing this change to `origin/development`; hosted gateway configuration and deployment remain outside scope.

Last updated 2026-12-03. Phase 02 was reviewed and deployed on company Vercel per the user.

- [x] Draft SRS and planning documentation
- [x] Core technology stack selected
- [x] Landing page authorized to implement
- [x] Minimal frontend setup (only if required)
- [x] Landing page implementation
- [x] Landing page local checks
- [x] Landing page acceptance reported by user

Phase 04 local participant registration passed review and is Accepted. The Phase 03 migration and PostgreSQL 17.12 development database are in place. See [[20-Approval-Gates]].

## Latest implementation report

The user completed a manual end-to-end test through the local frontend and confirmed in pgAdmin that the registration was saved in PostgreSQL's `public.participants` table. The local participant registration review passed. `frontend/app/registration.tsx` calls the local JSON route implemented in `backend/src/registration.ts` and mounted by `backend/src/app.ts` and `server.ts`. Development opt-ins and the local runbook are in [[phases/Phase-04-Registration-Backend]]. `rio_runtime` SELECT and INSERT on participants were verified during implementation.

During implementation, frontend strict lint, both TypeScript checks and both builds passed. API and Playwright testing covered validation, duplicate handling, failure states, local row creation, desktop and mobile behavior, and disabled production submission. See [[14-Testing-Plan]] and [[21-Development-Log]] for the test records.

The success UI correction is Implemented — Awaiting Review. The earlier small status message appeared below the cleared form without moving focus or scrolling. The corrected registration card displays the thank-you heading, successful registration, returned public ID and retention reminder after HTTP 201. It moves focus to the heading and removes the form after success. Frontend lint, typecheck and build passed, and real desktop and mobile registrations were confirmed in PostgreSQL. The proposed secure returning verification and separate weekly entry process are documented in [[06-User-Workflow]] and remain pending.

The user reports EC2 Node.js 24.23.0, npm 11.21.3, 2 GB swap, 19 security updates, restored SSH, a clone at `12582b3100bf66ad8976824301545927e45f2911`, a passed build and six passing security tests. Sydney RDS roles, TLS and the initial migration are verified per the user. All four application tables are empty and runtime uses restricted grants. See [[15-Deployment-Plan]] for the detailed inventory and proposed secure RDS integration. Sydney remains temporary, Mumbai remains the intended future region and local PostgreSQL remains the local development path.

The two pre-commit blockers were resolved and the approved 46 paths were pushed to `rio/development` at `12582b3100bf66ad8976824301545927e45f2911`. The subsequent Sydney Phase 1 profile passed all 13 backend tests, Prisma validation, both TypeScript checks and builds, and frontend lint locally.

On 2026-12-03, the user confirmed private health-only deployment at `fb1b16a2bda2624a63b502a23635182336565b02`. The EC2 build and all 13 tests passed. The enabled systemd service listens on `127.0.0.1:4000` only. Health and live RDS readiness passed, registration returned HTTP 404, and RDS runtime privileges were reduced to database CONNECT and schema USAGE. [[15-Deployment-Plan]] records the service configuration, commands and endpoint results. Local PostgreSQL remains the local development database. Wait for separate approval of the isolated synthetic registration plan, operator access and cleanup. Public backend deployment, frontend API integration and S3 application integration remain pending in [[20-Approval-Gates]].

The 2026-12-03 private Sydney registration entry point is Implemented — Awaiting Review. `backend/src/private-registration-server.ts` binds only to `127.0.0.1:4001`, checks operator authentication and the approved UTC deadline before parsing, and accepts only approved synthetic fixtures. It fails startup at or after the deadline, so a restart cannot reopen an expired test window. It reuses the existing registration route and the Sydney TLS configuration with a separate database login. [[15-Deployment-Plan]] has the deployment, grant, SSH, test and cleanup commands. [[14-Testing-Plan]] records local validation and the pending cloud matrix. Release, operator, window, RDS privileges and cleanup owner still require approval.

The user reported the EC2 build at `d41262851f24695fd02e68cacffbc61f6694f680`, 17 passing tests and one skip, and preparation of the temporary RDS role with verified column grants and login disabled. Read-only SSH confirmed the staged root-owned release and regional CA, healthy port 4000 with registration returning 404, and no port 4001 listener. Continue at the private release pointer and service account steps in [[15-Deployment-Plan]] after EC2 owner intervention. The private unit and login remain pending activation under [[20-Approval-Gates]].

Private EC2 preparation is complete and verified. The symlink points to the approved release, the unprivileged service identity and protected files are in place, and the staged unit passed `systemd-analyze verify`. The user populated both credentials. SSH verified their ownership, modes and nonempty status without reading the values, and staged two fictional fixtures. Port 4001 is closed and the port 4000 service PID stayed unchanged. The private environment remains disabled while [[20-Approval-Gates]] tracks operator access, the UTC window, RDS login activation and cleanup ownership.

The project owner is the operator and will perform DBA verification and scoped cleanup through their approved `rio_admin` access. The DBA reported verified TLS, zero RDS fixture collisions and a disabled temporary login. The dedicated passphrase-protected key is ready locally and its public key is staged on EC2 with the inactive SSH policy. The exposed token was invalidated. The masked rotation prompt was reopened with a 15-minute timeout, and the earlier proposed test slot did not open. Restricted access activation and a new approved window remain pending. See [[15-Deployment-Plan]].

Synthetic tests on EC2 identified a newline mismatch in the previous masked wrapper. The replacement operator token is installed in the protected EC2 file and its delivery through existing SSH directly into authorized client memory was verified. No local credential copy was saved. The user confirmed the 07:15–07:45 UTC test window. The source-restricted key with the matching expiry and the disabled service configuration are staged. The masked `rio_admin` prompt awaits the DBA's authentication and fresh collision check. The private service stays stopped until access checks and database activation succeed.

The owner verified restricted SSH forwarding, started the isolated backend and received HTTP 401 for an unauthorized request during the 07:15–07:45 UTC window. The owner stopped the private backend, restored the opt-in to false and disabled the temporary RDS login. The 07:45 SSH cleanup was independently verified. Port 4000 remains on PID 12827. A TLS-verified DBA query confirmed zero synthetic rows and a disabled temporary login. The proposed 08:00–08:30 UTC window is staged without active access and awaits confirmation. Authenticated persistence, duplicates and validation are still pending.

The private registration cloud test and scoped teardown completed on 2026-12-03 and are Awaiting Review. Both synthetic records persisted to RDS and were verified by exact ID and fixture fields. Duplicate and validation checks passed. Cleanup removed both rows and the temporary database role, revoked SSH access and cleared the test credential files. The private backend is stopped and the port 4000 service remains on PID 12827. See [[14-Testing-Plan]] and [[21-Development-Log]].

The private photo backend is Implemented — Awaiting Review. It accepts a validated pair under a participant-bound upload grant, records both object keys in the RDS reservation, and finalizes only after both S3 writes. It enforces two slots per configured weekly round, rejects an exact duplicate of the normalized main image, and reconciles expired reservations. The disposable PostgreSQL and mocked S3 tests passed. Website form integration remains pending successful cloud testing and separate approval. The demonstration uses pgAdmin and the AWS S3 console. The participant preview page and admin dashboard are deferred.

On 2026-12-03, the private photo candidate was packaged, checksum-verified and built in a mode-0700 EC2 staging directory. `npm ci`, Prisma validation, TypeScript and the build succeeded there. The EC2 suite returned 19 passed and one disposable-database test skipped. All 21 tests passed locally against the extracted archive with PostgreSQL 17 disposable test data.

The owner added the scoped IAM grant and confirmed bucket privacy, encryption and versioning. The EC2 synthetic object probe passed S3 data operations and anonymous denial. The masked DBA preflight passed. A separate root-owned photo release was prepared, and the restricted tunnel authenticated from the approved source. The 09:00–09:30 UTC test window was closed early after the 09:15 activation cutoff passed without a populated service credential or confirmed DBA activation. The photo service never started. EC2 access, credentials and the local tunnel were removed. Port 4000 remained on PID 12827. Recheck the final DBA role state and schedule a fresh window. See [[15-Deployment-Plan]], [[14-Testing-Plan]], [[19-Known-Issues]], [[20-Approval-Gates]] and [[21-Development-Log]].

The next masked DBA preflight passed. The controller automatically generated and set the protected EC2 photo-role password, leaving the role disabled and expired until activation in the approved 10:10–10:40 UTC window. The previously verified EC2 release and S3 permissions were reused.

The private S3 photo upload cloud test and scoped teardown are **Implemented — Awaiting Review**. In the isolated window, two synthetic entries and four matching images persisted to RDS and S3. Incomplete and invalid photos were rejected, idempotent retry preserved the reference, the third weekly entry was denied, and the expired partial-upload reservation reconciled. S3 accepted exact-key deletions and the final TLS-verified RDS query showed no application rows or temporary role. Private access and credentials were removed. Port 4000 health and readiness still passed on PID 12827. The bucket owner can verify prefix absence in the S3 console. See [[14-Testing-Plan]] and [[21-Development-Log]].

Controlled local website integration is **Accepted** per user report on 2026-12-03. Added the loopback same-origin server-side adapter (`backend/src/private-website-adapter.ts`) and connected the existing closing form and two-photo controls (`frontend/app/registration.tsx`, `frontend/app/globals.css`) without modifying `output: "export"` or the port 4000 service.

The `11:15–12:15 UTC` window was closed cleanly (local adapter/tunnel stopped, EC2 private unit/SSH/credentials removed, `FOUND: rounds=1, participants=0, submissions=0, images=0`, round `91001` and `rio_private_photo_test` deleted/dropped, and `dba-cleanup.py` post-cleanup parser fixed). Port 4000 remains active on PID 12827.

The end-to-end private flexible website demonstration (`2026-12-03 11:55–12:55 UTC`) completed and passed user verification. The user manually submitted fictional participant details and two photographs through `http://127.0.0.1:4300/#registration`, verified the participant, submission, and image metadata records in AWS RDS via pgAdmin, verified both encrypted objects in the AWS S3 console, and confirmed `DBA_CLEANUP_SUCCESS` (`0` rows across all four application tables and temporary role removed). Local adapter/tunnel, EC2 private unit, restricted SSH config/keys, and protected credentials were closed/cleared. Port 4000 (`rio-kolam-backend.service`) remains unchanged on PID 12827 (`/api/health` and `/api/ready` 200; registration 404). The default public static build (`frontend/out`) was restored with submissions disabled. See [[14-Testing-Plan]], [[15-Deployment-Plan]], [[20-Approval-Gates]] and [[21-Development-Log]]. Next approved step: public submissions, returning OTP verification, admin panel, and Mumbai cutover remain gated on separate approval.

At user request on 2026-12-03, the reusable supervisor demonstration environment (`demo-flexible-20261203`, `12:30–13:30 UTC` / `18:00–19:00 IST`) was armed on EC2 and locally (`http://127.0.0.1:4300/`).

On 2026-12-04, stale local processes on ports `4300` and `4401` were stopped (`Port4300=False`, `Port4401=False`), default public `frontend/out` was restored with submissions disabled, and permanent reusable scripts (`scripts/start-demo.ps1` and `scripts/stop-demo.ps1`) were created and syntax-validated. After the user restored EC2 port 22 access, `/etc/rio-kolam/private-registration/photo-window-close.sh` and `scripts/stop-demo.ps1` were updated to handle an already-removed `rio-kolam-private-photo.service` idempotently and distinguish SSH connection failures (`255`) from remote command errors. Live EC2 verification confirmed `stop-demo.ps1 -SkipRdsCleanup -SkipPublicBuild` exited `0`, port `4001` and temporary SSH/unit/credentials are closed, and port `4000` remains unchanged on PID `12827` (`/api/health` and `/api/ready` `200`, registration `404`). Next step: run `.\scripts\stop-demo.ps1` (with masked `rio_admin` prompt) to clean any remaining RDS/S3 demo data from the expired window, then run `.\scripts\start-demo.ps1` for the supervisor demonstration. See [[15-Deployment-Plan]], [[20-Approval-Gates]] and [[21-Development-Log]].

Update relevant Obsidian documentation after every implementation task, bug fix, design change, approved requirement change, and technical decision. Update this file and append to [[21-Development-Log]] using actual evidence, even if work fails or is only partially completed. Record decisions and approved requirement changes in [[18-Decision-Log]]. Explicitly requested read-only inspections must not modify any files. Never mark a future phase approved without explicit user authorization.

## 2026-12-04 — Phase 05 admin UI preview

The user authorized an isolated local admin frontend. Branch `feature/admin-panel` carries the existing demo documentation and untracked scripts without changing them. The new `admin/` app has App Router pages for login, dashboard, participants, gallery, entry details, rankings, winners, rounds and settings. `admin/lib/data.ts` contains fictional records and documented local assets, and `admin/components/store.tsx` keeps mock edits consistent across workspace routes. The current status is **Implemented — Awaiting Review**. See [[phases/Phase-05-Admin-Dashboard]] for local commands, [[14-Testing-Plan]] for verification, and [[21-Development-Log]] for delivery details. Integration with the earlier admin module awaits Ayyappan, user review and separate approval.

## 2026-12-04 — Local admin Stages A–D

**Implemented — Awaiting Review.** The integrated `admin/` routes use the new loopback `backend/src/admin-server.ts` and existing PostgreSQL data model. The standalone service provides verified accounts and sessions, protected reads and scoped Sydney S3 URL signing. The earlier mock data and preview login were removed. The local browser run verified two new fictional registrations and their photos through the actual admin UI after the existing website adapter saved records to disposable PostgreSQL and uploaded the fixtures into a local storage substitute. Role creation, EC2 deployment, a cloud test window and Stage E cleanup authority require separate approval. Procedure and commands are in [[15-Deployment-Plan]]. Ayyappan's module is optional. Judging, winner publication and live registration stay gated.

## 2026-12-04 — Stage E private Sydney demonstration in preparation

The user approved one fresh 60-minute window and a separate account, RDS reader and tunnel. The isolated EC2 admin release is staged and validated. The prior synthetic run left one participant, round, submission and two image manifests. The user approved exact cleanup only for those verified leftovers. The new run, manual end-to-end inspection and its cleanup remain pending. Operator commands, passphrase prompts and script review are recorded in [[15-Deployment-Plan]].

The prior run's separately confirmed exact cleanup passed, and the fresh reader and web verifier were prepared. The 06:32:07–07:32:07 UTC window was open at the time of this entry and has expired. The isolated EC2 admin API and local proxy deny anonymous data and image requests, and the reader passed verified TLS and read-only checks. Manual upload and inspection are with the user. New-run cleanup remains held pending the user's confirmation.


## 2026-12-04 — Registration and admin members revision

**Implemented — Awaiting Review locally.** The approved requirements are three database-configured weeks in Asia/Kolkata, December 16 launch, ages 18–60 inclusive, one row per normalized mobile, and two completed two-photo entries per active week. The private adapter and registration UI distinguish first-time registration, authorized returning participants, and the weekly limit. Backend paths are `backend/src/registration.ts`, `private-registration-server.ts`, `private-photo-routes.ts`, `private-photo-submissions.ts` and `private-website-adapter.ts`. `frontend/app/registration.tsx` retains the existing form layout. The admin details and gallery use `admin/app/(workspace)/participants/page.tsx`, `admin/app/(workspace)/gallery/page.tsx` and `backend/src/admin-read.ts`. `scripts/members-demo.ps1` handles local start and stop independently of the old time-boxed scripts. See [[14-Testing-Plan]] for actual verification and [[15-Deployment-Plan]] for build and launch commands.

The old Stage E approval has elapsed. Read-only EC2 inspection confirms PID 12827 and no private listeners. Shared URLs, authenticated cloud admin inspection, owner credential activation, and new RDS/S3 verification are outstanding. No production cutoff or exact round boundaries were approved. Public submissions remain disabled. Next approved work at this stage was local implementation and review. See [[20-Approval-Gates]] for access approval requirements.


## 2026-12-04 — Private Sydney laptop restoration

The isolated Sydney services were restored on EC2 loopback ports 4001 and 4002 with no fixed systemd runtime limit. Port 4000 stayed active with PID 12827. The laptop site and admin login listen on ports 4300 and 3001 through the source-restricted SSH tunnel. Both returned HTTP 200. The owner entered the replacement admin password and existing DBA password through the masked terminal. The two roles authenticated using verify-full TLS with independent credential validity.

The browser registered a fictional participant and completed two Week 1 entries under the same reference. Remaining chances displayed 2, 1 and 0. The third upload was blocked at the form and returned HTTP 409 through a direct authenticated upload request. A separate exact-ID check verified one matching participant, two completed entries and four private SSE-S3 objects matching their RDS metadata. Anonymous admin and both image-kind endpoints returned HTTP 401. The completed test records and files are retained. See [[15-Deployment-Plan]] for the local commands and [[14-Testing-Plan]] for the current result.


The live registration, RDS and S3 checks passed before 17:00 IST. Both applications are running and were left available for the operator. The masked credential reset completed, but the headed admin window did not acquire an authenticated browser session during the verification wait. Opening the two entries and four photos in the signed-in admin UI remains pending operator sign-in. The seeded Week 1 test is separate from production dates.


## 2026-12-04 — Indian mobile correction

**Implemented — Awaiting Review.** Enabled consented Indian mobile formats for the existing private laptop demo. The frontend renders the entire form by default, shows +91, looks up status automatically, asks for the private returning code for registered participants, and shows remaining weekly chances. Frontend and backend files are listed in [[21-Development-Log]]. The isolated photo service and local registration adapter were reloaded. Admin, SSH and the baseline service were left active. Automated tests and the same AWS readiness checks passed. See [[14-Testing-Plan]] for which cases were verified in AWS and which used disposable test data.


## 2026-12-04 — Submit Entry fix

**Implemented — Awaiting Review.** The private registration form reads the browser's actual profile and consent values for client validation and submission. It lists field and photo issues next to Submit Entry. Browser regressions passed for autofill, invalid optional email, invalid age, a valid two-photo submission, returning authorization and weekly limits. Only the local registration adapter was restarted. See [[14-Testing-Plan]] and [[21-Development-Log]].


## 2026-12-05 — Submit Entry click validation

**Implemented — Awaiting Review.** `frontend/app/registration.tsx` keeps Submit Entry clickable and checks the current form controls when clicked. Invalid fields, consent, photographs and returning codes receive nearby feedback. Closed rounds and the weekly limit block requests with a message. Only the local website adapter restarted. Frontend checks and browser verification on the running private site passed. See [[21-Development-Log]].


## 2026-12-05 — Vercel admin production preparation

**Implemented — Awaiting Review.** Hosted Next proxy configuration, gateway authentication, permanent Sydney reader profile, dedicated image-role validation and systemd template are prepared. Local registration, the public-disabled build, stable admin authentication and PostgreSQL/S3 data model remain preserved. The read-only EC2 check found only loopback listeners on the existing HTTP ports and no HTTPS gateway or permanent service. Company ingress and durable credentials require approved activation before the user deploys Vercel. See [[14-Testing-Plan]], [[15-Deployment-Plan]] and [[21-Development-Log]].


## 2026-12-05 — GitHub delivery

The tested implementation commit is 2ce638d636ce0ab989396720161e33757d152a4f. Both GitHub branches, feature/admin-panel and development, were verified at this commit before the documentation-only delivery record. Development advanced by fast-forward. Production gateway configuration and the manual Vercel deployment are pending.

## 2026-12-05 — Always-available client demo preparation

Status: **Implemented — Awaiting Review** for source and local validation. The hosted registration page and JSON API require tester access. Photo uploads retain their current limits by going directly to the authenticated AWS HTTPS gateway. The admin proxy retains the existing session and requires signed images from the configured private bucket. The dedicated loopback units support startup at boot and restart after failure. The default public registration build and port 4000 baseline were preserved.

The replacement admin verifier is staged on EC2 with root ownership and mode 0600. No cutover or live AWS workflow tests were performed. The approved company hostname, ingress, certificate, database roles, IAM scope and the user’s manual Vercel deployment remain outstanding. See [[15-Deployment-Plan]].

## 2026-12-05 — Standalone admin demo restored

**Implemented — Awaiting Review.** The existing admin UI can now run on Vercel in an opt-in, fixture-only profile. It includes authenticated dashboard counts, members and participant details, submission history, rounds, week-filtered gallery and both credited sample images. The AWS-backed app remains available under its existing profile. No registration or infrastructure changes were made. The next action is the user's manual admin-only deployment with the five server-side settings in [[15-Deployment-Plan]].

## 2026-12-05 — Standalone demo fixture correction

**Implemented — Awaiting Review.** Standalone sample registrations run from November 18 to 26, and sample submissions appear on November 28 and December 5, 2026, in IST. Fictional WhatsApp values use visibly masked +91 numbers. The competition start remains December 16, 2026, IST. See [[21-Development-Log]] for validation and scope.

## 2026-12-05 — EC2 IP HTTPS gateway preparation

**Implemented in part — Awaiting Review.** On existing Sydney EC2, Nginx and Certbot 5.10.0 are installed. The challenge-only HTTP site, enabled renewal timer and reload hook are verified. Baseline health and loopback listeners remain available. The app code accepts the exact approved upstream IP and the HTTPS template passed syntax validation. Public port 80 still timed out at the last check. Ingress, trusted certificate and live backend cutover are pending. See [[15-Deployment-Plan]].

## 2026-12-05 — Phase 1 sequential registration IDs

**Implemented — Awaiting Review.** New and backfilled participants have one permanent `RIO001`-style ID, and existing returning codes remain valid. Registration confirmation, admin members, gallery, details, dashboard, search and demo fixtures use the updated ID. The migration and 35 backend tests passed on disposable PostgreSQL 17. Prisma found no schema drift. Both app builds and their checks passed. Target migration and coordinated rollout remain pending. The HTTPS gateway is unchanged. Future judging requirements are recorded separately in [[02-Client-Requirements]].

## 2026-12-05 — Short entries, judges and independent scoring

**Implemented — Awaiting Review locally.** Registration and gallery show short entry references with legacy paths preserved. The existing admin app supports separate judge login, judge management, protected assigned-round reads, draft and finalized scoring, audit history, provisional/final averages and the highest final entry per participant/week. The scoring database role stays separate. The standalone fixture profile still works. Tests and builds passed. Trusted EC2 HTTPS and renewal passed. Hosted API readiness remains pending the Vercel origins, migrations, dedicated roles and controlled live acceptance described in [[15-Deployment-Plan]].


## 2026-12-07 -- Judge password controls and ten-point scores

**Implemented — Awaiting Review.** Create Judge and Reset Password now have independent masked-by-default visibility controls. Judge entry, criteria, individual totals and averages render out of 10. Verified all valid increments round-trip to existing integer points. Admin lint, typecheck, build and five tests passed. All 36 backend tests and desktop/mobile browser checks passed. A manual admin frontend deployment remains pending.


## 2026-12-07 -- Raw ten-point weighted scoring

**Blocked pending storage approval.** The requested one-decimal raw criterion marks yield valid totals that the existing integer score and revision columns cannot store exactly. Documented a precision-preserving migration and a separate proposed tie-breaking policy. Existing scoring remains in use.


## 2026-12-07 -- Exact weighted scoring implemented locally

**Implemented — Awaiting Review.** The local precision migration and coordinated admin API and frontend are active. All criteria are out of 10 with their approved weights. Local migration verification confirmed seven participants and unchanged submission and scoring counts. Historical scoring preservation and decimal behavior passed disposable PostgreSQL tests. Hosted deployment and tie-breaking remain pending.


## 2026-12-07 -- Participant ordering and administrator handover preparation

**Implemented — Awaiting Review.** Applicable participant tables show Registration ID before Participant Name. The optional Rio Hospital administrator verifier can be tested alongside the previous account. The official verifier requires the operator's approved email and masked password entry. Weighted scoring and judge password controls remain in use. Local verification passed and hosted rollout is held.


## 2026-12-07 -- Weekly results and participant updates

**Implemented — Awaiting Review locally.** Weekly rankings, reviewed winner approval and publication, website-only confirmations and updates, and proof-gated certificates are implemented. The owner-supplied Rio Hospital verifier was verified for expected metadata and protection. Hosted cutover is blocked on existing SSH access, a fresh recovery point and migration review. No official publication or public registration was enabled.


## 2026-12-07 — Final local pre-deployment refinement

**Implemented — Awaiting Review.** The provisional three-prize rules, exact criterion tie comparison, winner-only branded certificates, administrator downloads and onsite notices are implemented locally. Existing services and data were preserved. Production remains gated on authorized SSH, recovery and verified backend cutover, followed by the branch push and Vercel verification.

## 2026-12-11 — Client handover corrections

Implemented — Awaiting Review. The Admin workspace now offers a browsing-only competition selector, week-filtered participant counts, lifecycle actions and scoped recovery requests. The landing page retains approved event branding; registration clears stale lookup and credential state across competition and round changes. Sponsor images are content-validated and the hosted candidate uses the existing private S3 bucket, storing the key with sponsor metadata. Existing logos retain their inline fallback. The Sydney candidate built successfully and the synthetic S3 write, readback and scoped deletion passed. The guarded cutover used the 17:17 IST recovery point and masked migration credentials. Preserve the official registration lock and all existing data.

The Sydney demo cutover passed. Port 4000 stayed ready, the authenticated demo readiness probe passed, and anonymous port 4001 traffic received 401. The isolated demo remains distinct from official operations.

## 2026-12-12 — Official handover corrections

Implemented — Awaiting Review. The Admin competition list now shows separated cards, schedule-aware actions and exact completion blockers. Non-empty weeks require a published shortlist and qualifying entries require final publication. Empty weeks no longer block completion. Named removal supports paused or ended competitions and prevents removal of a running active competition. The official mode is independent of the demo deadline and uses separate database roles and private storage keys. A no-active official page shows the approved English and Tamil event names, keeps registration closed, and omits test assets.

Sydney has verified the official profile with registration closed and all three pre-existing official rounds intact. Both Vercel checks and exact demo cleanup follow the backend verification.

## 2026-12-12 — Admin weekly records and compact schedules

Implemented — Awaiting Review. Competition Records has scoped Participants, Submissions, Rankings, Shortlists and published Winners views. Configured weeks, row counts, search and pagination stay within the selected competition and week. Existing authorized participant details and entry details are reused. Historical entry links preserve the records tab and week. The dashboard and schedule show compact counts and IST windows. Official registration remains closed.

## 2026-12-12 — Public hero and closed registration form

Implemented — Awaiting Review. The public landing page keeps the English hero title and now shows the full registration form outside an authorized window. Closed attempts are blocked before the entry workflow. Official registration remains closed.

## 2026-12-12 — Official contact and draft saves

Implemented — Awaiting Review. The public page uses +91 76390 75222 from one contact setting. An expired or invalid Admin session now shows a new-tab sign-in action and retains the unsaved draft. Scoped gateway limits now allow larger valid draft settings.

## 2026-12-12 — Sponsor, prize and contact presentation

Implemented — Awaiting Review. Public landing page only. The Sponsors section rotates any non-empty configured list and reveals names and optional websites on interaction. Prizes use published configuration, and the duplicate registration WhatsApp button is removed.

## 2026-12-12 — Shortlist confirmation and Rankings

Implemented — Awaiting Review. The Rankings confirmation now publishes a valid persisted selection in one explicit action. Changed scores, recommendations and shortlist limits prompt review without replacing old publications. Rankings actions and the confirmation dialog have separate controls.

## 2026-12-12 — Recovery and final UI corrections

Implemented — Awaiting Review. Mobile-only recovery shares one public form and shows all eligible official requests in the Admin queue. Judges retains round assignments, Rankings hides unavailable controls, sponsor cards rotate without generated copies, and prize and winner information is clearly labelled.

## 2026-12-12 — Admin winner contacts and layout

Implemented — Awaiting Review. The Admin Winners workspace shows published certificate cards with scoped winner contact actions and a saved-state indicator in Combined Ranking. Schedule groups the current IST dates and metrics, and Dashboard weekly cards stretch together on desktop and stack on smaller screens.

## 2026-12-12 - Public landing page registration and Tamil copy

The public registration form stacks fields and uploads through 780 px and retains its desktop grid. The form, recovery controls and public rules now carry English-first Tamil translations. Registration, publication, infrastructure and competition state were outside the scope. Implemented - Awaiting Review. Client review is requested for the Tamil consent and prize eligibility wording.

## 2026-12-12 - Bilingual public landing page refinement

Implemented - Awaiting Review. Shared bilingual presentation now stacks labels and actions, with a compact Terms dialog and separate photo instructions, controls and filenames. The public form, recovery, receipt and participant certificate actions retain their existing behavior.

## 2026-12-12 - Compact bilingual registration controls

Implemented - Awaiting Review. Registration guidance, consent, returning-code help, important feedback and all Terms remain bilingual. Routine controls use English. Desktop upload cards share aligned label, instruction, picker and status rows. Narrower screens retain stacked cards.

## 2026-12-12 - Bilingual public judging criteria

Implemented - Awaiting Review. The five public judging criteria and 10-point explanation are bilingual. Existing icons and weights are preserved. English-only routine controls and the responsive photo layout were verified against edb4acc.

## 2026-12-12 - Compact public registration form

Implemented - Awaiting Review. Removed the repeated photo requirement from the registration heading, moved the shared file limits to the upload section and tightened registration spacing. Essential bilingual copy and required fields remain available, and code recovery stays collapsed by default.

## 2026-12-14 - Client revision phase 1 public landing page

Implemented - Awaiting Review. The local public landing page has the bilingual title, Tamil Nadu eligibility, daily participation instructions, 2026 event calendar, revised bilingual rules and four equally weighted public criteria. Four supplied sponsor groups are visible by default while active competition sponsor settings take priority. Release remains local pending compatible Phase 2 enforcement, judging and publication. The official sharing creative and revised prize list are pending.

## 2026-12-14 - Phase 2 revised competition workflow

Implemented — Awaiting Review. Phase 2 adds an opt-in workflow with one daily IST entry, a distinct eligible-only final round, four equal-weight criteria, explicit final shortlist and winner publication, and verified winners-only certificates. Admin and Judge views distinguish general and final activity. Existing workflows retain their limits, scoring and history. The local checkpoint includes Phase 1 through its parent commit. No hosted changes. Backend: 51 passed on disposable PostgreSQL 17. The direct adapter accepted a 10,055,767-byte JPEG and a 10,278,393-byte PNG in one entry and rejected a photo over 10 MiB.

## 2026-12-14 - Phase 3 final verification and coordinated release

Implemented — Awaiting Review locally. Production rollout is Blocked. The Admin preset supplies the confirmed IST submission windows, 10 places per shortlist and three final prizes. It leaves the final allowance pending and prevents activation. The public calendar shows the last eligible date for midnight cutoffs. The hosted candidate retains 5 MiB per photo at the adapter and photo API. No official draft or active competition was created. Existing hosted branch remains 8b9f43d.

## 2026-12-14 - Final-round allowance and sponsor marquee

Implemented — Awaiting Review. The RIO 2026 Admin preset uses one successful entry per shortlisted participant for the entire final, January 11 at 00:00 IST through January 16 at 00:00 IST exclusive. General rounds keep the daily IST allowance. Returning participants see bilingual eligibility and completion messages, and upload controls appear only while a verified finalist can submit. The default sponsor carousel now moves even at desktop widths. The 5 MiB per-photo limit and existing production infrastructure are retained.

## 2026-12-14 — Participant Updates and certificate compatibility
Status: Implemented — Awaiting Review. The owned participant-results final-shortlist query now passes the registration ID as PostgreSQL text. Certificates embed subset TrueType font programs. Scoped PostgreSQL regression passed for revised and historical results. Backend TypeScript and build, registration/Admin lint, TypeScript and builds, and Poppler/MuPDF English and Tamil render checks passed. Production activation is recovery-gated. The isolated lifecycle demo remains running.

## 2026-12-14 — Season 2 official product prizes and social thumbnail
Implemented — Awaiting Review. The landing page shows the three approved bilingual prizes before launch. The RIO Admin preset prefills the same visible prize rows; managed values and visibility take precedence after activation. The public JPEG preserves the supplied creative on a 1200 × 630 canvas and is referenced by Open Graph and Twitter. No changes to saved competitions, past awards or registration eligibility.

## 2026-12-14 — Associate Partners heading

Implemented — Awaiting Review. The public sponsor heading now reads Associate Partners. The sponsor cards and carousel are unchanged.

## 2026-12-14 — Production performance and controlled demo

Implemented — Awaiting Review. Public landing assets use a smaller display logo and responsive versions of the hero, About and upload examples. Staff previews are generated by the existing authorized S3 reader and retained only in a bounded server-memory cache. Review enlargement still opens the original. The gallery fetches review rows only for entries on the current page. Production rollout is staged and recovery-gated. The completed local and existing hosted test competitions remain available.

## 2026-12-14 — Concurrent photo submissions and production test preflight

Implemented — Awaiting Review. Registration now queues three authenticated uploads before parsing and keeps the existing two active slots. The frontend retries server-confirmed temporary upload congestion once with the same idempotency key. The staged adapter rollout is recovery-gated. The production test event is blocked on fail-safe public unpublishing and sanctioned Indian fixture numbers.

## 2026-12-14 — Instagram and safe competition deactivation

Implemented — Awaiting Review. The registration form has a dedicated Instagram panel. Staff can confirm Deactivate Competition by exact name, then use Reactivate while its schedule permits. The Admin-only release and additive status constraint migration are staged. The hosted demo requires sanctioned fixture contacts.

## December 17 — Season 2 Instagram profile removal

Implemented — Awaiting Review. The live Season 2 change removes the participant URL and manual review from registration, Admin participant and entry views, exports, rankings, shortlists and winners. The official hospital follow link, icon, button and mandatory confirmation remain. Existing profile records and review history stay in PostgreSQL.

Sources are `frontend/app/registration*.tsx`, `admin/components/client-workflow.tsx`, the participant and entry details, `backend/src/registration.ts`, `competition-entry.ts`, `admin-read.ts` and `client-workflow.ts`. See [[14-Testing-Plan]] and [[21-Development-Log]]. Tested on the local production and fixture builds. The deployed release is pending a fresh RDS restore point and cutover checks.

## 2026-12-18 — Competition start and winner announcement date update

Implemented — Awaiting Review locally on `feature/admin-panel`. Updated the Season 2 fallback schedule (`frontend/app/content.ts`), Admin event schedule preset (`admin/lib/rio-event-schedule.ts`), and corresponding backend test expectations (`backend/test/competition-ownership.test.mjs`) so the competition starts on December 19, 2026 (`2026-12-19`, ending `2027-01-16`) and the winner announcement is on January 18, 2027 (`2027-01-18`). Round 1 closes on December 26, 2026; Round 2, Round 3, and Final dates remain unchanged.

Frontend `npm run lint`, `npm run typecheck`, `npm run build`, and `node --test frontend/test/*.mjs` (12/12) passed, and `frontend/out/index.html` renders `19 December 2026`, `16 January 2027`, and `18 January 2027`. `admin` and `backend` checks did not run because `admin/node_modules` and `backend/node_modules` are not installed in this workspace. No hosted competition records, AWS resources, or deployments were modified.

## 2026-12-19 — Railway backend deployment preparation (`development`)

Implemented — Awaiting Review locally on `development`. Updated `backend/src/backend-config.ts`, `server.ts`, `admin-auth.ts`, `admin-server.ts`, `private-registration-server.ts`, `private-photo-storage.ts`, `admin-images.ts`, and `sponsor-storage.ts` to support `HOST`/`PORT` binding, inline secret/CA env fallbacks alongside EC2 `*_FILE` paths, `RIO_REGISTRATION_ORIGIN` CORS override, and `AWS_ACCESS_KEY_ID`/`AWS_SECRET_ACCESS_KEY` S3 credential fallback alongside EC2 IMDS.

Backend `npm run typecheck`, `npm run build`, and `npm test` passed (`43` passed, `0` failed, `3` skipped because `RIO_PRIVATE_TEST_PG_BIN` is unset). No changes were pushed or deployed, and no RDS/EC2/S3 resources were modified.

## 2026-12-19 — Railway compatibility for `backend/src/private-website-adapter.ts` (`development`)

Implemented — Awaiting Review locally on `development`. Updated `backend/src/private-website-adapter.ts` and `backend/test/private-website-adapter.test.mjs` to support `HOST=0.0.0.0` with dynamic `PORT`, configurable Railway private-networking upstream URLs (`*.railway.internal` over `http://` when `HOST=0.0.0.0`), and inline secret fallbacks (`RIO_PRIVATE_OPERATOR_TOKEN`, `RIO_REGISTRATION_PROXY_TOKEN`, `RIO_WEBSITE_RETURNING_KEY`) while preserving EC2 `127.0.0.1:4300` / `*_FILE` defaults and validation.

Backend `npm run typecheck`, `npm run build`, and `npm test` passed (`43` passed, `0` failed, `3` skipped because `RIO_PRIVATE_TEST_PG_BIN` is unset). No files were committed, pushed, or deployed.

## 2026-12-19 — Safe startup error allowlist in `private-registration-server.ts`

Implemented — Awaiting Review locally on `development`. Updated the `import.meta.main` catch block in `backend/src/private-registration-server.ts` to log allowlisted startup configuration error messages (`RIO registration startup: <message>`) without exposing secrets or unexpected stack details.

## 2026-12-19 — Read-only AWS RDS registration connectivity diagnostic

Implemented — Awaiting Review locally on `development`. Added `backend/src/diagnostics/check-registration-rds.ts`, npm script `diagnostic:registration-rds` in `backend/package.json`, and unit tests in `backend/test/check-registration-rds.test.mjs`. Reuses `sydneyRdsDatabase(process.env, "rio_official_photo_writer")` with `PrismaClient`/`PrismaPg` (5s connect/query timeouts, `SELECT 1`, clean `$disconnect()` in `finally`), printing `RDS_CONNECTIVITY_OK` or sanitized error categories (`CONFIGURATION_ERROR`, `NETWORK_ERROR`, `TLS_ERROR`, `AUTHENTICATION_ERROR`, `DATABASE_ERROR`).

Backend `npm run typecheck`, `npm run build`, and `npm test` passed (`45` passed, `0` failed, `3` skipped because `RIO_PRIVATE_TEST_PG_BIN` is unset). Did not execute against the official RDS database, and nothing was committed, pushed, or deployed.

## 2026-12-19 — SSH local-port-forward tunnel for `rio-registration` on Railway

Implemented — Awaiting Review locally on `development`. Replaced `nixpacks.toml` with Railpack V3 `backend/railpack.json` (`deploy.aptPackages: ["openssh-client"]`), added `backend/src/rds-ssh-tunnel.ts` (with `/usr/bin/ssh` fallback, `error` event handling, and `stopping` race guards), TLS `servername` + `RIO_RDS_SSH_TUNNEL` (`127.0.0.1:15432`) support in `backend/src/backend-config.ts`, tunnel lifecycle integration (including `closeIdleConnections` and fatal-loss exit timer) in `backend/src/private-registration-server.ts`, and unit tests in `backend/test/rds-ssh-tunnel.test.mjs`. `npm run typecheck`, `npm run build`, and `npm test` passed (`51` passed, `0` failed, `3` skipped). EC2 behavior and other Railway service startup commands are unchanged.

## 2026-12-19 — SSH tunnel integration for `admin-server.ts` on Railway

Implemented — Awaiting Review locally on `development`. Updated `backend/src/admin-server.ts` to reuse `resolveRdsSshTunnelConfig()` and `startRdsSshTunnel()` when `RIO_RDS_SSH_TUNNEL=true` before creating `db` (`rio_official_admin_reader`) or `judging` (`rio_official_judging_writer`) connections, closing the tunnel on `SIGINT`, `SIGTERM`, startup failure, server error, or fatal tunnel loss. Added lifecycle tests in `backend/test/admin-server-tunnel.test.mjs`.

## 2026-12-19 — Narrow `GET /api/event/winners` proxy in `private-website-adapter.ts`

Implemented — Awaiting Review locally on `development`. Added a GET-only `/api/event/winners` handler (preserving `workflow=1`) in `backend/src/private-website-adapter.ts` forwarding to `RIO_ADMIN_API_BASE_URL` over Railway private networking with a 5s timeout, `405` on unsupported methods, and sanitized `503 EVENT_WINNERS_UNAVAILABLE` errors. Added unit tests in `backend/test/private-website-adapter.test.mjs`.

## 2026-12-21 — Meta Pixel on public frontend

Implemented — Awaiting Review locally on `development`. Added Meta Pixel (`2209604346605021`) via `next/script` and `<noscript>` fallback in `frontend/app/layout.tsx`, and added `https://www.facebook.com https://connect.facebook.net` to `connect-src` in `frontend/next.config.ts`. Frontend `npm run lint`, `npm run typecheck`, `npm run build`, and `node --test frontend/test/*.mjs` (12/12) passed. Nothing committed, pushed, or deployed.

## 2026-12-28 — Participant Updates diagnostics (Task 1)

Accepted by the user on 2026-12-28. Local branch `fix/participant-updates-diagnostics`, branched from `68a82fb`. The user reported the cause of the live 404s: `RIO_EVENT_PARTICIPANT_UPDATES_ENABLED` was unset on the registration service.

- `backend/src/backend-config.ts`, `private-registration-server.ts`, `admin-server.ts`: startup warnings `PARTICIPANT_UPDATES_DISABLED` (registration service) and `PUBLICATION_DISABLED` (admin service).
- `backend/src/participant-results.ts`, `private-website-adapter.ts`: one log code per lookup failure, without Registration IDs, mobile numbers or database messages. Every mismatch keeps the same public 401.
- `backend/test/participant-updates.test.mjs`, `backend/test-support/official-database.mjs`: scenarios through gateway, service and a disposable PostgreSQL with the official grant scripts.

Checks: `npm run typecheck` and a `tsc` build passed. `npm test`: 78 passed, 0 failed, 4 skipped without PostgreSQL; 90 passed, 10 failed with PostgreSQL 16.16. The same ten test names fail on `68a82fb` (81 passed, 10 failed); causes are in Known Issues. A later added check confirms that an unknown ID and a wrong mobile run the same six database statements (10 of 10 focused results pass). Committed locally; nothing pushed, migrated or deployed.

## 2026-12-28 — Shortlist publication reasons (Task 2)

Accepted by the user on 2026-12-28. Local branch `fix/shortlist-publish-reasons`, branched from the Task 1 commit.

- `backend/src/client-workflow.ts`: `GET /workflow/shortlist/:week` returns `publishBlockers` and `publishFrom`. Publish rules are unchanged, except that `canPublish` is now false when the competition is neither active nor paused, matching the existing publish refusal.
- `admin/lib/shortlist-publication.ts`, `admin/components/client-workflow.tsx`, `admin/app/globals.css`: Rankings lists every reason Publish is disabled and shows the shortlist limit returned by the API.
- `backend/test/shortlist-publication.test.mjs`, `backend/test-support/official-database.mjs`, `admin/test/shortlist-publication.test.mjs`: score, select, publish, public feed and Participant Updates in revised mode with the official database roles.

Checks: backend typecheck and build passed; `npm test` 78 passed, 0 failed, 5 skipped without PostgreSQL, and 100 passed, 10 failed with PostgreSQL 16.16 (the ten names already listed in Known Issues). Admin lint, typecheck, build and 7 tests passed. The Rankings screen was checked in a browser with synthetic data from blocked to published, and the public shortlist component rendered the published feed. Committed locally; nothing pushed, migrated or deployed.

## 2026-12-28 — Dropped photo uploads (Task 4)

Accepted by the user on 2026-12-28 and committed locally. Backend on `fix/dropped-photo-uploads`; website on `fix/dropped-photo-uploads-web`, based on the live `15a56c5` in `.claude/worktrees/dropped-photo-uploads-web`.

- Cause: the browser gave up at 30 seconds (person check) and 60 seconds (submission), and the upload gateway at 65 seconds. The gateway also let each sending phone hold one of two processing places.
- `frontend/lib/person-check-copy.ts`: checks a 1280 px copy. If the copy is refused, the original is checked before the participant is told. The server still checks the original on submission.
- `frontend/lib/photo-upload.ts`, `frontend/app/registration.tsx`, `frontend/app/globals.css`: uploads continue while data moves; they stop after 45 seconds without movement or 290 seconds in total. Progress is shown as a percentage. Originals are submitted unchanged and a retry keeps its upload key.
- `backend/src/bounded-photo-upload.ts`, `backend/src/private-website-adapter.ts`: the gateway accepts uploads for 300 seconds, drops them after 60 seconds without data, and separates receiving from the two processing places. It holds at most 20 submissions or 160 MB, and retries a busy registration service itself. Other requests keep the 65 second limit.
- Tests: `backend/test/slow-photo-uploads.test.mjs`, `frontend/test/photo-upload.test.mjs`. Release steps: [[22-Release-Plan-Tasks-1-2-4]].

Checks: backend `npm test` 115 passed, 0 failed, 0 skipped with PostgreSQL 16.16; typecheck and build passed. Website lint, typecheck, build and 39 tests passed. In a browser at 0.8 Mbps with two 5 MB synthetic photos, the live version failed its photo check at 31 seconds; the new version passed the check in about 5 seconds and submitted in 105 seconds. After a lost answer, a retry returned the same entry. The resized copy gave the same verdict as the original in 145 of 145 generated scenes. The separate test-only commit `0e4395e` passed 111 of 111. Nothing pushed, migrated or deployed.

Release preparation (2026-12-28): Tasks 1, 2 and 4 are accepted and ready on `fix/dropped-photo-uploads` and `release/tasks-1-2-4-sites`; the release itself is Pending Approval. Next approved action: none until the user pushes. Task 3 starts only after this release is live and checked.

## 2026-12-28 — Publish with reviewed unscored entries

Implemented — Awaiting Review. Local branches `release/shortlist-unscored-backend` (`c9dcc62`) and `release/shortlist-unscored-sites` (`54a7fef`), on top of the Tasks 1, 2 and 4 release branches. No migration or grant change.

- `backend/src/client-workflow.ts`: publishing needs `unscoredReviewed`, recounted under the workflow lock. Refusals: `UNSCORED_CONFIRMATION_REQUIRED` (422) and `UNSCORED_COUNT_CHANGED` (409). An empty shortlist is refused while entries are unscored. Each publication logs the round, version and unscored count.
- Same file: an entry left unscored at publication could never be scored, even after Reopen, because the server asked for a revision of a score that did not exist. It can now be scored after Reopen. While the shortlist is published the answer is `SHORTLIST_PUBLISHED` (409).
- `backend/src/admin-read.ts`, `admin/`: the tick, the reason text, and the label "Unscored" instead of "Pending Review" once a round is published. The dashboard's Pending reviews total leaves those entries out.
- Tests: `backend/test/unscored-shortlist.test.mjs`, `backend/test-support/shortlist-desk.mjs`.

Checks: backend 132 of 132 tests, admin 8 of 8, frontend 39 of 39; lint, typecheck and builds passed. In a browser with 290 synthetic entries: tick, refused stale count, publication, dashboard, schedule and gallery labels, landing page, Participant Updates for a shortlisted and a non-shortlisted participant, and judge scoring after Reopen. Next approved action: none until the user reviews.

## 2026-12-28 — Slow database connections in rio-registration

Implemented — Awaiting Review. Local branch `fix/registration-connection-limit`, one step ahead of `release/shortlist-unscored-backend`. The release branch itself is unchanged.

- `backend/src/private-registration-server.ts`: opening a database connection, or waiting to start a transaction, may take 5 seconds instead of 2. The 2-second query limit is unchanged.
- `backend/src/private-website-adapter.ts`: the gateway waited only 3 seconds for the availability check that runs before each request, so the first change alone would not have helped. It now waits 7.5 seconds.
- `backend/test/registration-connection.test.mjs`: a connection that takes 3 seconds succeeds, a dead one is given up after 5 seconds, and the gateway accepts a slow answer but refuses a stuck one.

This reduces failed requests. It does not make connections faster, and the reason they became slower on 28 December is not known.

## 2026-12-28 — Connection reuse in rio-registration

Implemented — Awaiting Review. Added to `release/shortlist-unscored-backend` at the user's request. Nothing pushed. This replaces the limits in the entry above.

- `backend/src/private-registration-server.ts`: idle connections are kept for 5 minutes instead of 10 seconds, with TCP keep-alive on. Checks arrive about every 15 seconds, so each one was opening a new connection. Opening a connection, or waiting for a transaction, may take 3 seconds.
- `backend/src/private-website-adapter.ts`: the availability check waits 4 seconds, because the website's server stops waiting after 5.
- `backend/test/registration-connection.test.mjs`: two real 15-second gaps reuse one connection; dropped idle connections are replaced without an error; a connection lost during a query fails only that request. With the old 10-second setting the reuse test fails.
- Backend: typecheck and build passed; tests 135 of 135, none skipped.

Next: the user's "go", then the 15-minute connection check in [[22-Release-Plan-Tasks-1-2-4]] before the sites are pushed.
