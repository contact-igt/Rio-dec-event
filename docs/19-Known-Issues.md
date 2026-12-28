# Known issues and blockers

## 2026-12-19 — 50 MiB photo path

Local private upload validation allows 50 MiB per photo, with a 101 MiB multipart request limit for two photos plus overhead. Hosted use still requires route-specific gateway limits and capacity verification; the current hosted standard remains 5 MiB unless its existing readiness gate is enabled.

> See [[20-Approval-Gates]] for approved scope and current status.

Future implementation decisions: exact round schedule, client assets, judging rubric, tie and repeat winner policies, certificate eligibility, provider/budget/access approvals. AI accuracy unmeasured, previous images not yet supplied. OTP and WhatsApp setup may require lead time. Deadline tight; manual fallback required. Record new issues with severity, reproduction, owner, status and resolution evidence.

## Phase 02 review limitations
- Registration tools are local previews. Terms acceptance currently previews the competition rules until approved terms are supplied. Submission remains disabled.
- Confirmed campaign copy and the public schedule and prize placeholders are visible. The prior event gallery and potential sponsor are hidden while assets and approval are pending. See the [[02-Client-Requirements]] checklist.
- A licensed Proxima Nova font file was not supplied. The campaign bundles the verified Mulish fallback and Montserrat locally.
- ESLint 9 remains in use because the current Next ESLint configuration includes import and JSX accessibility plugins whose published peer ranges end at ESLint 9.

## Redesign review notes

- The single closing registration form retains local fields and photos within the page. The preview clears on reload and keeps first-time and returning drafts separate. The terms control previews the campaign rules while final terms are pending.
- The courtyard art is decorative. The two matched submission examples still need approved photographs of the same Kolam showing the participant's name and the participant beside it. The sponsor and previous competition gallery are still hidden pending confirmation.

## Phase 03 dependencies

The user reports successful migrator authentication and migration status checks in pgAdmin. The applied schema matches the catalog. For Phase 04 the user granted runtime SELECT and INSERT on participants and those grants were verified. Ledger rows remain owner-only. See [[phases/Phase-03-Database-Storage]].

Local registration uses self-attestation. Phone ownership, returning identity, final terms, photo evidence and weekly submission processing are still pending. The local per-process rate limit is suitable for this test and is not a production abuse control.

The isolated Sydney registration and photo cloud tests passed and the temporary test access was removed. The photo test verified two weekly submissions, four encrypted image objects, recovery from a partial upload and scoped teardown. S3 accepted the exact DELETE calls. A post-delete HEAD returned HTTP 403 with the EC2 role's limited permissions. The bucket owner can independently verify absence using the run prefix and separate probe key in [[15-Deployment-Plan]]. Public backend exposure and website form integration remain pending. One-day RDS backup retention limits recovery, and Mumbai access and cutover remain pending.

## Resolved pre-commit findings

- **Ignore coverage.** Added targeted exclusions for common AWS and SSH credential paths, local secrets, exports and private artifacts. Git probes verified the exclusions and preserved both environment templates and the Prisma schema and migration SQL. Keep arbitrary secret files outside the checkout.
- **Local database guard.** Server startup uses the canonicalized connection string from `backend/src/local-registration-db.ts` in local registration mode. Tests using the installed driver confirm that URL query overrides are rejected and inherited connection defaults cannot redirect the localhost configuration. The public route remains disabled.
- **Private operator deadline (P2).** The private entry point now fails startup without a future approved UTC deadline and rejects authenticated requests at that deadline or later. It checks again after parsing to prevent a late body from reaching the database. The cloud test remains pending.

## Phase 05 admin integration limits

The integrated admin workspace uses protected sessions and a dedicated read-only role. The single-process session store drops sessions on restart. The disposable verification substituted S3 transport and did not exercise the actual EC2 role, RDS connectivity or private admin tunnel. A scheduler, judging and tie rules, and winner publication are pending product approval. Ayyappan's module is optional.


## 2026-12-04 — Shared demonstration blockers

The Stage E deadline elapsed before the interrupted password reset and authenticated cloud admin inspection could be verified. EC2 confirms neither private port is listening and the health-only baseline is active. Earlier demo records and objects are outside scope for deletion. The next isolated release requires owner-side masked DBA reactivation and a fresh admin verifier. The EC2 IAM role currently cannot read the bucket-level Public Access Block setting. Use the prior console verification or have the bucket owner recheck it. No company-approved HTTPS path or independently verified link exists yet. Production round boundaries, returning identity verification and public submissions remain separately gated.


Local verification left one stopped disposable PostgreSQL fixture directory at `C:\Users\admin\AppData\Local\Temp\rio-admin-browser-SMXhpU`. Automatic removal was blocked by terminal policy. It belongs to the local browser test, not RIO's local or RDS databases. No process is using it after `pg_ctl -m fast -w stop`.


For the restored laptop-only Sydney run, the old Stage E lockout and expired verifier were superseded by the new isolated verifier. The remaining admin verification requires operator sign-in at `http://localhost:3001/login`. Live registration and the matching RDS/S3 content checks passed, both apps remain up, and unsigned image access was denied. No external HTTPS links are required.


## 2026-12-05 — Permanent admin deployment blockers

A read-only EC2 inspection found no HTTPS listener on port 443 and no installed permanent admin service. Still required are an approved gateway hostname and ingress, durable masked AWS credentials and permission verification, service cutover and a live cross-environment smoke check after manual Vercel deployment. The current I/O limits are documented in [[15-Deployment-Plan]].

## 2026-12-05 — Hosted client demo cutover

The replacement admin verifier is staged. Both client URLs and AWS integration acceptance remain blocked by the approved gateway hostname, ingress/TLS configuration, dedicated AWS access and manual Vercel deployment. Existing Stage E remains separate.

## 2026-12-05 — EC2 IP gateway cutover blockers

The EC2 role is denied security-group inspection and the external ACME HTTP endpoint timed out. The owner must apply the approved two IPv4 rules to `rio-backend-sg`. Hosted service activation additionally needs the precise Vercel origins, approved database credentials and verified access to the dedicated hosted admin S3 reader role. Keep the HTTPS proxy disabled until the hosted authentication gates are verified.

## 2026-12-05 — Hosted application cutover after trusted TLS

Ingress and certificate renewal now pass. App paths intentionally return 404 at the gateway during preparation. Remaining requirements are the two exact Vercel production origins, the authorized RDS migration window and credentialed DBA session, least-privilege hosted PostgreSQL roles, and a working dedicated hosted admin S3 reader role. Cloud writes and manual Vercel deployment remain pending.


## 2026-12-07 -- Event rollout blocked on authorized EC2 access

SSH to the existing instance timed out. A fresh RDS recovery point, read-only database counts and separately authorized migration credential entry are still required before the backend rollout. Both Vercel projects track the feature branch, so the verified commit remains unpushed until the backend is compatible. Final certificate design and localized text, public winner names/photos and client competition settings are still pending.

## 2026-12-11 — Handover limits

The current hosted website is demo-only and retains the existing deadline. The final official dates, production profile and public launch are pending separate approval. The original participant-specific one-chance report was not reproduced on live data. The traced UI did restore the prior returning code automatically; the new code clears it and refreshes the context. Existing and newly normalized sponsor assets coexist until an Admin replaces an older logo. A permanent test-data purge remains pending exact-ID approval.

## 2026-12-12 — Official activation remains a client decision

The isolated demo gate expired as scheduled. The official profile must verify the empty public snapshot and private service readiness before Vercel release. Preserve the three existing official legacy round rows without exposing them as the active schedule. The operator creates and activates the actual competition when dates and details are approved.

## 2026-12-14 - Client revision phase 1 public landing page

The supplied assets cover four sponsor groups. The final 1200 x 630 share creative and revised prize list were absent. The custom domain returned HTTP 404 on December 14. Local canonical and Open Graph URL use the verified Vercel origin. Image tags and public asset verification are pending the official creative. The proposed January 23 prize event is unapproved.

## 2026-12-14 - Phase 2 revised competition workflow

Hosted capacity and readiness are pending approval and verification. Confirm final entry allowance and exact IST times before configuring the official event. The sharing thumbnail and revised prize list remain pending. The custom domain previously returned 404 and was not retested or changed during this local phase. Use the existing Vercel address.

## 2026-12-14 - Phase 3 final verification and coordinated release

Sydney SSH at 13.239.85.156:22 timed out twice before authentication, including a strict known-host attempt with the existing owner key. Verify existing instance reachability and restore access from the authorized current IP. The RDS recovery point and protected-write baseline, hosted 10 MiB capacity and live staff sign-in were unavailable for verification. Pending client work remains the final prize list, official sharing thumbnail and final submission allowance. Custom-domain work is assigned separately. Cleanup, official activation and staff training remain separate.

## 2026-12-14 - Final-round allowance and sponsor marquee

The final submission allowance is resolved. The official competition remains inactive, and the prize list and sharing thumbnail remain pending. Production judging, entry and publication mutations are restricted to isolated fixtures.

## 2026-12-14 — Participant Updates and certificate fixes
PostgreSQL could not infer the registration ID type inside jsonb_build_object (42P18), causing the revised Participant Updates endpoint to return 503. Poppler omitted certificate title and participant name because the embedded font program was WOFF. Both fixes passed local verification. Pending the guarded production rollout, the live release may still exhibit these issues.

## 2026-12-14 — Production performance and controlled demo

Actual Sydney upload capacity is unverified. The isolated PostgreSQL/model/disk test hit upload backpressure at five simultaneous users. Production uses direct HTTPS uploads to Sydney, and the 5 MiB limit remains. EC2 cannot describe the RDS instance or recovery point under its existing role. The official profile cannot simultaneously open a private test competition for guest submissions and keep the event out of the public competition feed.

## 2026-12-14 — Concurrent photo submissions and production test preflight

The shared registration limit remains 30 requests/minute and the existing direct-upload Nginx rule remains 6 requests/minute per source IP with burst 6. Sydney registration capacity and CPU credit balance are still unverified. An incomplete official-profile event cannot be hidden by Pause or ordinary archival. The existing US fixture phone range is rejected by the official Indian-number validation. No official demo activation was attempted.

## 2026-12-14 — Instagram and safe competition deactivation

The new hosted test needs approved Indian fixture numbers and permitted photos. The isolated fixture phone range is ineligible on the official profile. The earlier completed hosted event remains available. The official schedule remains inactive.

### December 17 — Instagram profile release cutover

Blocked on fresh Sydney RDS recovery evidence. The 11:55 IST point expired at 12:15 IST, and the EC2 role cannot read the live RDS backup timestamp. The existing production release continues to serve the active Season 2 competition.

## 2026-12-28 — Participant Updates diagnostics (Task 1)

Resolved on 2026-12-28 by the test-only commit `0e4395e`; the full suite passes with PostgreSQL. Previously, ten PostgreSQL-backed test results failed identically on `68a82fb` and with Task 1. They run only when `RIO_PRIVATE_TEST_PG_BIN` is set.

- "revised policy isolates IST limits…": uploads 9–10 MB photos, but the default limit is now 5 MB.
- "2,000 participants…", "official draft edits…", "exact official test cleanup…": the failure above leaves its competition active, so theirs cannot start.
- "22 IST dates…": same first cause, then the 15-per-minute lookup limit when that is removed.
- "private photos persist…": expects a 10 MB file to be too large, but this route now allows 20 MB and rejects it later by type.
- "isolated admin reads…", "separate judges score…": expect entries that the stopped photo test never created.
- "competition ownership…", "private registration succeeds…": parent tests that fail because their subtests fail.

Local checks used PostgreSQL 16.16. PostgreSQL 17 is not installed on this Mac.

## 2026-12-28 — Shortlist publication reasons (Task 2)

- The live Week 1 limit was not read. No source file contains a shortlist limit of 8, so a displayed limit of 8 can only be a saved setting; a count such as "8 shortlisted participants" is the number published.
- Any new or approved score clears an unpublished saved selection, so the places must be selected again.
- The full public website was not run against the local backend because it accepts only an HTTPS backend address.

## 2026-12-28 — Dropped photo uploads (Task 4)

- Railway ends any upload after five minutes. Two 5 MB photos need about 0.3 Mbps, two 10 MB photos about 0.6 Mbps, and two 20 MB photos about 1.2 Mbps. Slower participants see a message asking for a stronger signal. Going further needs resumable or separate photo uploads.
- The person-check comparison used generated scenes based on one demonstration photograph, not real participant photographs.
- The registration service keeps its 55 second limit. It only receives photos from the gateway over the private network, so slow phones do not affect it.
- An entry is dated when the photos finish arriving. A slow upload that crosses midnight IST counts for the new day, as before.
- Local tests did not include Railway's own network, a real phone or the hosted cross-origin upload address.
- `backend/deploy/rio-ip-gateway.nginx.conf` describes the earlier server, with an 11 MB limit. It was not changed.

## 2026-12-28 — Publish with reviewed unscored entries

- The confirmation is a count, not a record of each entry being opened. The system does not check that every photograph was viewed.
- A judge's gallery still counts unscored entries as pending after publication.
- The browser check used a local stand-in for the upload gateway and had no photographs.

## 2026-12-28 — Slow database connections in rio-registration

- Eight database connection timeouts were logged between 12:57 and 13:26 IST on 28 December, after none since 22 December. The cause of the slower connections through the SSH tunnel is not confirmed.
- Contributing cause: the service closed idle connections after 10 seconds while checks arrive about every 15 seconds, so it kept reconnecting. The fix keeps them for 5 minutes. Why opening a connection became slower is still unknown.
- A new connection that needs more than 3 seconds still fails. If a connection stops responding without closing, the first request on it fails after 2 seconds and the next one gets a new connection.
