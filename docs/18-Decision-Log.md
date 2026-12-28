# Decision log

## 2026-12-19 — Local 50 MB registration photo limit

The user requested a 50 MB upload limit in the registration form. Set the private form and backend maximum to 50 MiB per photo; keep the hosted standard limit at 5 MiB unless its existing gateway readiness flag enables the larger path. Two photos plus multipart overhead require a 101 MiB request allowance. This local change does not authorize gateway configuration or hosted deployment. Status: Implemented — Awaiting Review.
| Decision | Status |
|---|---|
| Single public landing page, private admin | User selected |
| No participant dashboard; verified repeat upload | User selected approach; OTP provider pending |
| Minimum age 18; two entries/week, two photos each | User confirmed; proposed age 60 maximum pending |
| Full week-wise gallery, suspicion flag and AI recommendations | User specified |
| Human final decision | Confirmed design |
| Next.js + separate Express + PostgreSQL/Supabase + Prisma | Historical selection. See 2026-12-02 for provider transition. |
| Best entry per participant for top 10 | Proposed; client rule approval pending |
| AI provider/thresholds/rubric | POC and approval pending |
| Automatic certificates/WhatsApp/email | Proposed automation; eligibility and channel approval pending |
| Exact round schedule, tie rules, repeat winner policy | Pending |
| Hosting, budget, provider credentials | Pending |
Record future decisions with date, owner, rationale and evidence. Do not mark proposed as approved.

## 2026-11-30 — Current user decisions
- Core stack accepted for planning. Provider, budget and infrastructure approvals remain pending.
- Landing page only authorized to implement, including minimal frontend setup. All other work locked.
- User acceptance and subsequent authorization are separate decisions.

## 2026-11-30 — Documentation maintenance and phase ownership
- The user clarified that implementation tasks, bug fixes, design changes, approved requirement changes, and technical decisions require updates to relevant Obsidian documentation, including [[17-Project-Progress]] and [[21-Development-Log]]. Record decisions and approved requirement changes here. Explicitly requested read-only inspections must not modify any files.
- The user confirmed that Phase 03 owns database schema design, relationships, and private cloud storage setup. Phase 04 owns registration API request and response schema finalization, backend implementation, and integration.
- Phase 03 and Phase 04 remain locked. Implementation approval covers only the landing page frontend and its essential setup.

## 2026-11-30 — Permanent standards and campaign brief
- The user established project-wide design, coding, commenting, accessibility, documentation, and handover standards in AGENTS.md and the existing vault.
- The user confirmed RIO Children's Hospital, December 16, 2026 launch, four weekly rounds and three winners per week. Saturday prize distribution is planned. Final round dates, prize details and sponsor approval are pending.
- The user confirmed 18 as the minimum age. The proposed 60-year maximum remains pending. Phase 02 uses one WhatsApp number field and separate required locality and full address fields. The returning verification method remains pending.
- Only Phase 02 and essential frontend setup are approved. The official hospital site is a read-only brand and contact reference.

## 2026-11-30 — Phase 02 implementation decisions
- Use Next.js App Router and static export for the standalone landing page. Registration preview data and photo object URLs are temporary and browser-local. No submission or persistence is available.
- Use the official logo, palette, locally bundled Montserrat and Mulish, and credited licensed Kolam photography. Leave example photography reserved and conditional sections hidden until appropriate assets or approvals are supplied.
- Phase 02 delivery is Implemented — Awaiting Review. User acceptance and authorization for any other phase remain separate.

## 2026-11-30 — Phase 02 redesign decisions

- User authorized a landing-page-only redesign inspired by the mockup, using the verified RIO logo and typography, navy primary actions, neutral or navy functional icons and restrained backgrounds. Existing approved campaign copy, rules, schedule information and placeholders are authoritative.
- Decorative generated Kolam artwork may be used with clear attribution. Generated people, faces, participant photography, winner photography and branding are prohibited. Participant submissions still require original handmade Kolams.
- Use one registration component at the top and bottom, linked to one page-local draft provider. Share each mode across the two locations, keep first-time and returning drafts separate, and clear all draft state on reload. Approval covers frontend preview only.

## 2026-12-02 — Single registration form
- Supervisor feedback, relayed by the user, replaced the previous dual-form layout. The only registration form is in “Let Your Creativity Shine This Margazhi.” Every Register Now CTA targets it.
- The hero retains approved copy, highlights and Kolam artwork. Registration remains a frontend preview with submission disabled. The landing page is Implemented — Awaiting Review; no later phase was authorized.

## 2026-12-02 — Hero artwork crop
- User feedback authorized a visual correction limited to the existing hero image positioning. The artwork uses a moderate responsive zoom and slight rightward shift to emphasize the Kolam and crop excess far-right floor.
- The source image, hero dimensions, left gradient, content and all other sections remain unchanged. Phase 02 remains Implemented — Awaiting Review; no later phase was authorized.

## 2026-12-02 — Tighter hero framing

- The user requested a tighter crop of the existing courtyard image to bring the Kolam into focus and crop out the excess floor at the right edge. Desktop and tablet use separate scale and positioning values. The stacked mobile image keeps the entire motif visible. Phase 02 is Implemented — Awaiting Review.

## 2026-12-02 — Infrastructure and Phase 03 authorization

The user reports supervisor review and company Vercel deployment of Phase 02. The user authorizes a local Phase 03 foundation and draft SQL for review. Amazon RDS PostgreSQL and private Amazon S3 supersede the earlier Supabase database and storage plan. Local PostgreSQL 17 and planned private filesystem storage support development while AWS access is pending. Authentication and returning verification remain undecided.

## 2026-12-02 — Migration preflight

The developer configured local runtime and migration roles. Prisma readiness and read-only catalog inspection verified the runtime connection and separate effective privileges. Use the runtime URL only for Express and inject the migration URL only in the approved migration shell. The initial SQL remains pending explicit approval.

## 2026-12-02 — Applied local migration and AWS access

The user reports applying the initial migration as `rio_migrator`, confirming status and clearing the temporary URL. Read-only catalog verification confirmed the resulting schema and role separation. Runtime table grants await Phase 04 approval. The user reports company AWS account access. Keep local PostgreSQL for development and plan private RDS PostgreSQL and S3 after allocation, permissions, region, network and budget approval.

## 2026-12-02 — Local first-time participant registration

The user authorized the form and participant endpoint for synthetic local registrations only and granted SELECT/INSERT on participants. Retain the current schema. Record consent time and require eligibility self-attestation in the request. Treat a public ID as a reference. Keep images local and optional in the registration test. Opt in independently on frontend and backend development processes. Public registration and all downstream steps need separate approval.

## 2026-12-02 — Local registration review passed

The user accepted the local first-time registration flow after manually submitting the frontend form and confirming the saved participant row in PostgreSQL through pgAdmin. Next work is AWS prerequisite preparation. Private Amazon RDS PostgreSQL and private S3 provisioning and integration remain subject to separate approval.

## 2026-12-02 — Registration receipt and weekly workflow

The user requested a prominent local confirmation following the verified insert. Show and focus a confirmation containing the exact public participant ID and a reminder to keep it. The future competition workflow separates one-time registration from secure returning verification and a weekly entry form. Each round permits two entries with two photos per entry. Lock submissions at the weekly limit and make two slots available when the next round opens. This records the workflow for planning and does not authorize its implementation.

## 2026-12-02 — Temporary Sydney infrastructure

The user reports supervisor approval for AWS development in Sydney until Mumbai access becomes available. EC2, TLS-verified private RDS login and role-based private S3 object operations passed per the user. Record the existing resources and prepare gated integration. Local PostgreSQL remains the local development database. Mumbai cutover, RDS migration, deployment and private cloud registration require explicit approval.

## 2026-12-02 — Resolve pre-commit blockers

The user authorized Git ignore hardening and a local PostgreSQL startup guard correction. Pin the driver target and reject alternate target configuration in the local registration path. Keep source files and Prisma SQL visible. The correction does not authorize staging, pushing, cloud registration or deployment.

## 2026-12-03 — Sydney RDS application plan

The user confirmed the Sydney RDS bootstrap and requested a review-ready plan. Preserve the local PostgreSQL path and the production registration gate. Proposed choices are explicit Sydney RDS target and full TLS validation, dedicated runtime credentials, least table privilege and an isolated, separately approved synthetic test path. These choices await review before implementation.

## 2026-12-03 — Sydney Phase 1 implementation

User authorization covers the separate health/readiness profile and local tests. The backend supplies structured PostgreSQL options with the Sydney instance name and regional suffix validated, the runtime role and database fixed, and explicit TLS trust. Keep local startup behavior and all RDS registration gates. The private test design, grant changes and rollout still require approval.

## 2026-12-03 — Sydney private health-only release

The user confirmed the private EC2 deployment and verified readiness against Sydney RDS. The runtime role keeps database CONNECT and schema USAGE, and the service uses a root-managed regional CA and systemd credential delivery. Keep the listener on loopback and registration disabled. Any isolated synthetic registration test requires separate approval of operator access, minimum database grants and test data cleanup. See [[20-Approval-Gates]].

## 2026-12-03 — Proposed private registration control boundary

The plan proposes a dedicated process and temporary RDS login for private testing. This preserves the deployed unit, release and database identity on port 4000. A named operator uses restricted SSH local forwarding and a test-window token. A DBA verifies and removes the exact synthetic rows. Approval and exact Prisma column-grant verification are pending. See [[15-Deployment-Plan]].

## 2026-12-03 — Private registration implementation approved

The user authorized the isolated entry point, synthetic policy and disposable local PostgreSQL verification. Use a fixed fictional payload with a fixture allowlist for normalized WhatsApp numbers, and keep the health role free of application table grants. Prisma emits INSERT for all 12 participant columns and needs SELECT on only `id`, `public_id` and `whatsapp`. Cloud deployment, operator authorization, test window, RDS grants and cleanup ownership remain pending.

## 2026-12-03 — Absolute operator expiry

The user approved the P2 fix. The private operator token uses the approved absolute UTC end, checked at startup and on requests. Retain the same timestamp across restarts and align it with the independent PostgreSQL password expiry. The systemd runtime limit remains in place.

## 2026-12-03 — Private cloud preparation handoff

The user authorized non-privileged preparation through existing EC2 SSH access. The EC2 owner retains responsibility for privileged setup and credential entry. Operator access, the UTC test window, RDS login activation, and cleanup ownership require explicit approval before the private registration test starts.

## 2026-12-03 — Private EC2 unit preparation approval

The user authorized staging the private release symlink, service identity, protected configuration and unit, subject to terminal confirmation for sudo. Use a disabled service environment and manual vault-based credential entry while the operator access, test window and RDS activation gates remain locked.

## 2026-12-03 — Preparation confirmed and demonstration priority

The user confirmed sudo execution for the pending preparation. The isolated EC2 unit is staged and verified with its activation gate closed. The user identified a demonstration of synthetic registration in RDS, private S3 photos and an operator-only participant preview as the next priority. Cloud registration testing and application changes for S3 or the preview remain separately gated.

## 2026-12-03 — Demonstration scope revised

The user will operate the private test and handle authorized `rio_admin` verification and cleanup. After registration testing, prioritize private S3 photo uploads and website form integration. Show synthetic participant details in pgAdmin and images in the AWS S3 console. Defer the participant preview page and admin dashboard.

## 2026-12-03 — Operator token delivery approved

The user approved cryptographic generation in the existing EC2 credential file and transfer through their authorized SSH connection directly into the test client's memory. Retain the existing validation and deadline. Keep the secret out of visible output, logs and local files. The registration test and teardown remain subject to the approved UTC window and access controls.

## 2026-12-03 — Registration test completed and next scope proposed

The isolated Sydney registration test verified two synthetic database writes, normalized and concurrent duplicate prevention, and server-side validation. The exact test rows, temporary database role and operator access were removed. The next proposed implementation uses the existing private Sydney bucket and a protected website form test. Confirm photo ownership and the durable data relationship before approving schema or role changes. Demonstrate data in pgAdmin and objects in the AWS S3 console.

## 2026-12-03 — Private S3 photo implementation authorized

The user approved the existing Sydney S3 and EC2 IAM route, two validated photos, RDS image metadata and two submissions per participant per week in the private development environment. Use the existing rounds, submissions and submission image relationships. Persist the reservation and both object keys before S3 writes, and finalize only after both writes succeed. Protect the public registration and website integration gates. Temporary cloud grants, the synthetic round and the cloud test window require their own approval.

## 2026-12-03 — Isolated Sydney cloud photo test preparation

The user directed cloud photo test preparation and requested only a bucket-scoped `s3:GetBucketVersioning` addition to the existing EC2 role. Bucket-owner verification covers Block Public Access and the existing demo-prefix permissions. Both cloud configuration reads were denied to the EC2 role during preflight. Use an isolated checksum-verified release, one pinned synthetic round, a dedicated temporary photo role and a fresh 30-minute UTC window. The existing EC2 health service remains the baseline. Controlled website integration stays pending its own approval after verified cloud results.

## 2026-12-03 — Sydney private photo test window confirmed

The bucket owner confirmed the scoped IAM policy, all public access blocks, disabled bucket versioning and SSE-S3. EC2 verified the effective S3 data permissions with a single generated PNG. The user approved 09:00–09:30 UTC for the isolated private photo test and accepted DBA activation and scoped cleanup responsibility. The source-restricted operator key and temporary credentials expire at the approved cutoff. Keep the port 4000 backend and public website gate unchanged.

## 2026-12-03 — Fresh private photo test and teardown completed

The user approved 10:10–10:40 UTC after the protected credential was prepared. The isolated photo flow and scoped teardown passed during that window and are awaiting review. The test reused the existing EC2, RDS and S3 development infrastructure. The controlled website form remains separately gated. The approved demonstration scope uses pgAdmin and the S3 console.

## 2026-12-03 — Controlled local website integration

The user authorized controlled local website integration implementation and local testing only. To preserve the public Next.js static export (`output: "export"`) and keep operator credentials out of the browser bundle, a dedicated loopback server-side adapter (`backend/src/private-website-adapter.ts`) serves the static export and proxies same-origin requests to the isolated private backend (`http://127.0.0.1:4401` by default). The existing registration form (`frontend/app/registration.tsx`) requires an opt-in build flag, a loopback HTTP origin and a live adapter status check before activating, registers the participant first, holds the returned participant ID and an idempotency key for safe photo retry without duplicate registration, and keeps public builds disabled. Cloud demonstration and deployment remain separately gated.

## 2026-12-03 — Cloud demonstration preparation

The user accepted the controlled local website integration and authorized preparation for the manual end-to-end AWS cloud demonstration without activating cloud access. Proposed a 60-minute window (`2026-12-03 11:15–12:15 UTC` / `16:45–17:45 IST`) with a 45-minute startup gate (`11:15–12:00 UTC`) so the user has ample time to submit the form at `http://127.0.0.1:4300/` and verify participant, submission, and image metadata rows in pgAdmin and both objects in the AWS S3 console prior to scoped cleanup.

## 2026-12-03 — Cloud demonstration window approved

The user approved the `2026-12-03 11:15–12:15 UTC` (`16:45–17:45 IST`) demonstration window, temporary RDS role (`rio_private_photo_test`) and synthetic round (`91001`), restricted SSH access, private service activation, local website adapter startup, manual form submission, pgAdmin and S3 console verification, and scoped cleanup prior to the deadline. Public submissions and port 4000 remain unchanged.

## 2026-12-03 — Proposed protected demo mode for flexible fictional details

The user requested a protected demo mode allowing flexible fictional participant names, ages, addresses, and WhatsApp numbers for the supervisor demonstration instead of the single hardcoded participant fixture, while preserving server-side validation, operator authentication, duplicate prevention, weekly limits, and scoped cleanup. An implementation plan was prepared without modifying the active cloud service or landing page design. Implementation and deployment await explicit user approval.

## 2026-12-03 — Protected flexible demo mode approved for local implementation

The user approved closing the `11:15–12:15 UTC` window and implementing/testing the protected flexible demo mode locally (`RIO_PRIVATE_DEMO_FLEXIBLE_SYNTHETIC=true`), allowing varied fictional names, ages (`>= 18`), relation names, localities, addresses, optional emails, and sample photos while restricting normalized WhatsApp numbers strictly to `+12025550100–+12025550199` and requiring exact-ID cleanup predicates. Fresh cloud activation (`11:55–12:55 UTC` / `17:25–18:25 IST`) awaits explicit approval.

## 2026-12-03 — End-to-end website demonstration verified and reusable procedure documented

The user completed the manual website demonstration during the `11:55–12:55 UTC` window, confirmed the saved RDS rows in pgAdmin and both S3 objects in the AWS S3 console, and confirmed `DBA_CLEANUP_SUCCESS`. Temporary EC2 access and credentials were removed, the default public static export was restored with submissions disabled, and the reusable supervisor demonstration procedure was documented in [[15-Deployment-Plan]] so future approved demos can reuse the staged EC2 release and scripts without recreating infrastructure.

## 2026-12-04 — Isolated Phase 05 admin UI scope

The user authorized a separate `admin/` Next.js application on `feature/admin-panel`, using port 3001 and a typed synthetic dataset. The attached design references guide composition, while the existing RIO logo and licensed cultural photos provide verified visual assets. The preview uses shared browser memory and a CSS chart. Actual staff authentication, integrations, judging policy, schedule approval and winner publication remain separate decisions. Review the earlier admin module when Ayyappan supplies it.

## 2026-12-04 — Local admin integration approved

The user approved local Stages A–D. The earlier admin module is optional. The isolated Express admin entry uses a single file-backed scrypt account, server-side short sessions, a dedicated read-only database profile and namespace-pinned S3 GET signing. Stages A–D require no new database tables. The existing private registration and upload route, public page and port 4000 service are outside the change. Stage E, cloud privileges, any deployment and scoring or publishing remain separately gated.

## 2026-12-04 — Stage E Sydney demonstration approved

The user authorized one bounded 60-minute private Sydney demonstration using the existing infrastructure, a dedicated RDS reader and a separate restricted admin tunnel and service. The user will manually register, upload and inspect the records. Preserve new submission records until the user confirms inspection is complete. The user separately authorized cleanup only for verified leftovers from the older synthetic run. Existing registration demo scripts stay unchanged pending review of proposed coordination changes.


## 2026-12-04 — Three-week members and protected demonstration

The user approved three configurable weeks, ages 18–60 inclusive, mobile-based lookup, authorized returning entries and two completed submissions per participant per week. The December 16 launch is retained. This implementation uses a server-authenticated returning code for the fictional demo and existing PostgreSQL slots and private S3. Production identity verification is a separate decision. The user requested a separate manually stopped environment. Preserve the normal credential and session checks, upload grants and signed URL expirations. The user has no confirmed company-approved domain, VPN or HTTPS proxy and authorized continued implementation and read-only AWS review. Shared ingress and cloud activation remain pending.


## 2026-12-04 — Laptop-only demonstration

The user will demonstrate on their laptop. Use the existing restricted EC2 SSH route to the two loopback services. No external hosting, domain or HTTPS relay is required. Keep the isolated units running until manual stop, while retaining independent admin session, upload-grant, signed-URL and database credential expiration controls. Preserve all existing records and photos.


## 2026-12-04 — Indian mobile demo input

The user approved Indian mobile input using consented test details in the existing private, operator-only AWS laptop demo. Use +91 by default and normalize ten-digit input to the canonical international number. Preserve the full form before lookup. Accept registrations and photo entry only within the existing secured private workflow. Legacy fictional test profiles stay isolated, and existing US demonstration records are preserved. No extension to public registration was authorized.


## 2026-12-04 — Form validation source

Use the private registration form's current controls for profile and consent validation and submission. Keep server validation, authenticated returning access and the weekly limit in force. Show users which values block submission instead of silently treating the React draft as browser validity.


## 2026-12-05 — Submit Entry interaction

The user approved replacing the pre-submit disable gate with click-time inline validation. Retain the synchronous request lock and temporary button disabling during registration and upload. Display closed rounds and exhausted weekly chances when Submit Entry is clicked.


## 2026-12-05 — Hosted admin transport

The user authorized code, documentation, validation and GitHub integration for manual Vercel deployment. Use independently scoped server-to-server identity over HTTPS, unchanged browser session semantics, a durable root-managed account, separate read-only RDS login and approved IAM object-read role. A single Sydney service can recover via systemd and administrators can sign in again after a session expires or a process restarts. Company DNS, TLS termination, firewall/IAM/DB provisioning and live cutover need approval. Start with an existing approved gateway where possible.

## 2026-12-05 — Always-available client demo

The user authorized preparation of an isolated hosted client demonstration on existing Sydney AWS infrastructure. The user will deploy both Vercel projects manually. Registration is restricted to authorized demo testers and admin access continues to require the existing admin session. The website sends photos directly to the authenticated EC2 HTTPS endpoint to preserve both existing upload size limits. The shared API gateway, hostname, costs and AWS privilege activation remain separate approval gates.

## 2026-12-05 — Standalone admin profile

Use the existing read-only admin API shapes and screens with a separate fixture source. Select the profile explicitly on the Vercel admin project. Store the selected administrator's scrypt verifier and an independent session signer as server-only Vercel variables. Signed cookies allow validation across instances without a database. Throttling is per instance and logout clears the browser cookie. The existing AWS session and authentication remain unchanged.

## 2026-12-05 — Fictional admin demo dates and contact numbers

The user authorized historical-only fixture activity through December 5, 2026, and masked fictional Indian WhatsApp values. Use a separate demonstration history for the sample entries and keep the actual competition schedule. Preserve the existing fictional-data banner and sample names.

## 2026-12-05 — Use the existing public IP as the demo gateway

Pin the exact Sydney public IPv4 for gateway upstreams, preserving separate HTTPS DNS allowlists for browser origins. Terminate TLS on existing EC2 with an automatically renewed Let's Encrypt IP certificate. Keep the other ports private. The existing address can change on stop/start, so coordinate reissuance and an allowlist update if AWS changes it.

## 2026-12-05 — Sequential registration ID and future judging

Use a PostgreSQL bigint sequence and keep UUID primary keys. Allocate existing registration IDs deterministically and preserve former references for signed returning codes. Show one lifelong registration ID in the registration and admin views. The meeting also requested multiple judge creation, separate roles, individual scores, average score per entry and highest-score selection. Record those as future requirements only.

## 2026-12-05 — Independent score and short entry references

Use existing participant, round and slot uniqueness for short entry references while preserving existing idempotency and storage identifiers. Maintain one separate judging database connection. Reuse the existing admin authentication service and give judges distinct password accounts and sessions. Require the roster to be fixed after the first saved review. An entry can show a provisional average from finalized scores and becomes final only after all required judges finalize. Highlight each highest final entry while keeping tied entries visible for later review.


## 2026-12-07 -- Preserve the judging storage scale

Present and accept scores out of 10 in tenths. The admin frontend converts at the existing API boundary. Historical 63 points appear as 6.3/10 and an entered 0.1 is stored as one point. Keep integer storage, revisions, server-side limits and exact ranking comparisons to preserve order and ties. No score backfill or database migration is required.


## 2026-12-07 -- Review decision needed for weighted totals

The previously approved ten-point display retained whole-number storage. The new raw ten-point criteria with percentage weights need finer precision. Proposed exact numeric totals in existing storage units and versioned raw marks in JSONB. Preserve historical rows and tie order. Client tie-breaking approval is separate from the schema decision.


## 2026-12-07 -- Approved precision migration

The user approved numeric totals in the current storage units, plus a coordinated backend and admin update. The API uses an explicit weighted-tenths-v1 contract. Integer products preserve each score and exact sums rank finalist entries sharing the same required roster. Equal entries stay flagged, and the proposed between-participant tie rules remain pending separate approval.


## 2026-12-07 -- Verify the named administrator before replacement

Use the existing scrypt and session model with a distinct optional verification account and display name. Keep the original verifier active during testing. Reserve both administrator email addresses from judge creation and require separate replacement approval.


## 2026-12-07 -- Exact weekly rankings and protected participant notices

Rank only fully judged entries by exact weighted sum. Keep equal-best entries for review and resolve no ties automatically. A versioned, explicitly approved snapshot is the sole public results source. Public fields are limited to week, place and registration ID pending approval of identified content. Winner count, repeat-winner treatment, publication and certificate eligibility remain configurable. Participant notifications are on-site only, and PDF retrieval uses the existing signed returning proof.


## 2026-12-07 — Provisional demo winner and certificate rules

The user approved the five-criterion tie order for the provisional demo and a manual recorded decision if still tied. Repeat weekly winners are allowed. The certificate uses the existing logo, winner name and stable ID derived from publication week, place and registration ID. Downloads are generated on demand. The demo labels and placeholders remain pending final artwork approval.

## 2026-12-11 — Client handover boundaries

Keep Mangaiyarum Margaliyum as the fixed public brand. Internal competition names belong in the Admin workspace. The selected Admin browsing context never activates a public competition. Pause retains the public competition and stops entries; completion requires published results where applicable. Deletion requires the exact name and hides the competition without removing its records. Permanent cleanup is a separate approved exact-ID operation. Store newly uploaded sponsor images privately in S3 and serve visible assets through the existing gateway. Keep the demo disclosure until the separately verified official profile is in service.

## 2026-12-12 — Official profile and cleanup separation

Admin publication safeguards apply to ended competitions with real entries. An operator can instead use named soft deletion of an ended or paused competition. The official app uses dedicated roles and the configured active schedule. An authenticated gateway profile distinguishes official mode from the expired demo. The operator approved the exact two managed demo IDs and the three exact legacy round IDs in the verified inventory, with the official database, Admin accounts and Judge account excluded.

## 2026-12-12 — Historical browsing and publication records

Use the existing authenticated history API and private photo routes. Historical rankings reuse the existing finalized ordering. The shortlist view reads stored publication candidates and scores. The winner view reads the latest published prize positions and the score from the shortlist snapshot available when those prizes were published. If older data lacks a publication score or original rank, leave it unspecified. Historical score and publication routes are read-only, while the existing active workflows and authorized returning-code recovery are preserved.

## 2026-12-12 — Public hero and closed registration form

Separate form visibility from submission authorization. Use the existing public schedule refresh to reopen the workflow after activation. Keep server-side window enforcement, returning-code recovery, participant results and certificate access independent.

## 2026-12-12 — Official contact and draft saves

Treat draft HTTP 401 as a session failure before validation or persistence. Use the normal Admin login and preserve form inputs during retry. Keep unchanged authentication expiry, database roles and registration state.

## 2026-12-12 — Sponsor, prize and contact presentation

The approved sponsor carousel moves for all non-empty sponsor lists. It repeats display elements only, pauses during interaction and shows a static wrapping list for reduced motion. The prize grid uses visible prize settings and actual prize positions. Missing details and unconfigured gift hampers are omitted.

## 2026-12-12 — Shortlist confirmation and Rankings

Keep the shortlist approval audit version. Record approval and publication in one transaction when an authorized Admin confirms a valid saved selection. Keep exact scoring, unique participants, limit, round scope and version checks. The final winner save, approval and publication remain separate actions.

## 2026-12-12 — Recovery and final UI corrections

Preserve global public recovery responses and rate limits. Prefer the matching active registration. If historical matches are ambiguous, the existing request anchors the queue item and an administrator selects a verified registration before resetting one code. Keep the consent to publish a winner name in the existing publication snapshot. Older awards without recorded consent display registration IDs.

## 2026-12-12 — Admin winner contacts and layout

Extend the existing Admin-only history awards response with an opt-in phone and locality projection. Use the publication snapshot for the score and bind certificate links to that version. Reuse the scoped participant detail view. Keep address and email in the existing on-demand details response. Public results are unaffected.

## 2026-12-12 - Public landing page registration and Tamil copy

Confirmed client feedback authorizes bilingual public registration and rules, the approved religious-design and Instagram prize eligibility wording, and a single-column mobile registration form. The existing consent meanings, mandatory Instagram confirmation and optional promotional checkbox are retained.

## 2026-12-12 - Bilingual public landing page refinement

Use one English-first bilingual text layout. Keep the approved legal and consent meanings, the existing Tamil font and all rules. Use a compact close icon with a bilingual accessible name. Apply bilingual text to the existing update and certificate actions without translating unrelated sections.

## 2026-12-12 - Compact bilingual registration controls

Keep bilingual content where it supports participant understanding. Use English for routine actions, transient loading states and technical file labels. Retain bilingual approved rules, consents and Instagram prize eligibility wording.

## 2026-12-12 - Bilingual public judging criteria

Use the supplied Tamil wording for the public judging criteria and display each existing weight once. Keep compact cards with full-width descriptions on narrow screens.

## 2026-12-12 - Compact public registration form

List upload formats and the 5 MB limit once by the photo cards and associate it with both file controls. Keep the English and Tamil instructions, consent and validation where they affect participant decisions.

## 2026-12-14 - Client revision phase 1 public landing page

Use the client-approved December 16, 2026 through January 16, 2027 event presentation, with winners announced January 17. Separate three general rounds from the exclusive final round. Each general round can shortlist ten unique eligible participants and overlaps across rounds are allowed. The final uses new entries and selects ten finalists before three prize winners. The landing calendar uses event-scoped fallback dates and the existing API supplies configured general rounds, competition period and availability. Do not infer an official opening or closing hour.

## 2026-12-14 - Phase 2 revised competition workflow

Use a server-side Asia/Kolkata date key per participant and competition. Reserve the key atomically with the entry and release it on failed upload. Final eligibility is derived from published general-round shortlists. The same participant qualifies once across rounds. The final allowance is configurable as daily or once for the entire round pending client choice. The four-criterion rubric is versioned as equal-tenths-v2. Scores are stored in the existing hundred-point format, with previous five-criterion scores untouched. Final shortlist selection, shortlist publication and winner publication have distinct gates. Corrections retain prior snapshots until explicit republication.

## 2026-12-14 - Phase 3 final verification and coordinated release

The user confirmed midnight IST, inclusive at opening and exclusive at closing. General rounds run from December 16 to December 27, December 27 to January 3, and January 3 to January 10. The exclusive final runs from January 11 to January 16. The public page shows the last eligible day of each. General shortlist releases are permitted from the closing day. The preset uses January 16 for final judging and shortlist selection/publication, and January 17 for the winner announcement. Editable publication gates default to midnight on the confirmed days and still require explicit Admin action. The final-entry allowance must be confirmed before activation. Preserve the verified 5 MiB production ceiling until the full hosted path and capacity pass verification.

## 2026-12-14 - Final-round allowance and sponsor marquee

The client confirmed one final-round entry per shortlisted participant for January 11–15. Set ONCE in the current event preset. Future competitions retain the configurable final policy. Keep default sponsors moving under normal motion preferences, even when four cards fit. Visual repeats carry no accessible actions. Competition-specific sponsors retain priority.

## 2026-12-14 — Participant Updates and PDF hotfix
The approved hotfix preserves participant authentication, competition ownership, existing publication snapshots and certificate identifiers. Cast only the revised final shortlist membership query parameter and subset the existing certificate fonts. No migrations, grants or official competition changes are required.

## 2026-12-14 — Approved prize and sharing assets
The client supplied the product artwork and approved Refrigerator (பிரிட்ஜ்), 32-inch LED TV (32″ LED டிவி) and Silk Saree (பட்டுச் சேலை). Use the existing prize settings for the current preset. Preserve the supplied Coming Soon wording in the sharing image and review it before opening registration.

## 2026-12-14 — Associate Partners heading

The client approved Associate Partners as the exact public sponsor heading.

## 2026-12-14 — Production performance and controlled demo

Authorized targeted performance changes, bounded isolated load tests and guarded rollout. The official workflow uses the same active competition for public browsing and guest entry. It has no separate authenticated audience for a test competition. Do not activate a hosted test event under this profile or change the official schedule. Use the retained completed event for authorized review. Cleanup requires separate approval.

## 2026-12-14 — Concurrent photo submissions and production test preflight

The new request allows a brief public test event, with a mandatory non-destructive way to remove it from the official feed if interrupted. Pause closes entry but still displays the event. Completion requires the end and pending publications to be resolved; archive requires completion. Preserve the prior event and retain the official closed presentation. Keep the global registration rate guard and per-IP Nginx limits; absorb short bursts before multipart parsing.

## 2026-12-14 — Instagram and safe competition deactivation

Keep Pause distinct from Deactivate. Paused events remain visible with entry closed. A deactivated event frees the public slot without archiving, deleting data, or changing its schedule. Reactivation reuses rounds and judge assignments. The lifecycle transaction uses the existing competition lock and waits for accepted uploads or rejects while reservations remain.

### December 17 — Personal Instagram profile data

Per the client change, the public form retains self-confirmation of following RIO Hospital. Personal profile URLs and past checks stay in the database for compatibility and are excluded from operational Admin displays and ranking, shortlist and award decisions. Legacy browser requests remain compatible during backend-first rollout. Historical shortlist and winner snapshots retain their original contents.

## 2026-12-18 — Competition start and winner announcement date update

Per user instruction, updated the competition starting date (and Round 1 opening) from December 16, 2026 to December 19, 2026 (competition period December 19, 2026 to January 16, 2027), and the winner announcement date from January 17, 2027 to January 18, 2027 in `frontend/app/content.ts` and `admin/lib/rio-event-schedule.ts`. Round 1 closing (`2026-12-26`), Round 2, Round 3, Final round (`2027-01-11` to `2027-01-15`), and finalist announcement (`2027-01-16`) remain unchanged.

## 2026-12-19 — Railway backend compatibility decisions

Keep EC2 loopback defaults (`127.0.0.1` and ports `4000`/`4001`/`4002`), `*_FILE` secret paths, and EC2 IMDS S3 credentials as the default behavior. Support Railway via opt-in `HOST=0.0.0.0`, dynamic `PORT`, inline secret/PEM env fallbacks (`RIO_RDS_CA_PEM`, `*_PASSWORD`, `RIO_ADMIN_ACCOUNT_JSON`, `RIO_ADMIN_PROXY_TOKEN`, `RIO_PRIVATE_REGISTRATION_TOKEN`), `RIO_REGISTRATION_ORIGIN`, and `fromEnv()` when `AWS_ACCESS_KEY_ID` and `AWS_SECRET_ACCESS_KEY` are set. Omit `private-website-adapter.ts` on Railway because Vercel already serves the Next.js frontends.

## 2026-12-28 — Participant Updates diagnostics (Task 1)

The user approved Task 1 from `68a82fb` on a new branch and accepted the result. Unknown Registration IDs and wrong mobile numbers must share one public response and run the same database statements, while logs carry separate codes. A rejected internal service token now returns 503 instead of 401, because the 401 message told participants to check correct details.

## 2026-12-28 — Shortlist publication reasons (Task 2)

The user approved Task 2 without an import-by-ID feature or any way to bypass scoring. The server decides and returns the publication reasons; the admin only words them. The Week 1 shortlist limit is the value saved in Competition Settings. The value 10 in `admin/lib/rio-event-schedule.ts` only prefills a new competition, and the 10 in `frontend/app/content.ts` only appears while no active competition is loaded.

## 2026-12-28 — Dropped photo uploads (Task 4)

The user accepted Task 2, required the outdated tests to be repaired in a separate commit, and approved Task 4 before Task 3. A resized copy may be used only for the early person check; originals are submitted unchanged. The upload limit is five minutes because Railway's documented limits end request bodies there. Receiving photos no longer uses a processing place, since a longer limit alone would let two slow phones block everyone else.

## 2026-12-28 — Publish with reviewed unscored entries

The user replaced the rule that every entry must be scored before any shortlist is published, for general rounds of the revised workflow only. The confirmation carries the number of unscored entries and the server recounts it. A draft score counts as unscored. Implementation choices awaiting review: an empty shortlist cannot be published this way, and unscored entries in a published round are labelled "Unscored".

## 2026-12-28 — Approvals

- The user approved the unscored-shortlist change for the Tasks 1, 2 and 4 release. The push waits for the user's "go".
- The user asked for the `rio-registration` connection fix, then Task 3 on a separate branch for the next release.

## 2026-12-28 — Connection fix joins tonight's release

- The user added the `rio-registration` connection fix to the Tasks 1, 2 and 4 release: keep idle connections for 5 minutes, 3 seconds to connect, 4 seconds for the gateway check.
- The user replaced the "no new timeouts" check before the push with a 15-minute check after the backend push. The sites are pushed only if it passes.
- The user approved Task 3 as built, for the next release only.
