# Decision log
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
