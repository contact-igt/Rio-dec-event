# Phase 05 — Admin Dashboard
Authorization: The user approved local Stage A–D implementation on 2026-12-04. Live Sydney deployment and Stage E remain pending separate approval in [[20-Approval-Gates]].
## Read first
AGENTS.md and relevant docs: 07-UI-UX-Requirements, 08-API-Specification.
## Implementation
The separate `admin/` app uses the Next.js App Router, React, TypeScript, Tailwind CSS, local Mulish and Montserrat fonts, Lucide icons and a CSS bar chart. Its shared layout provides desktop sidebar collapse, mobile drawer navigation and an admin profile link. It uses the original RIO logo and licensed local cultural photography, with credits in the UI.

The integrated app retains all nine routes. It uses real sign-in, auth-checked reads, participant and submission pagination, actual round and dashboard counts, and scoped image retrieval. No fallback fixtures are shipped in the workspace. The review, rankings and winners pages show their pending status. Settings shows the active account and competition without edit controls.

From the repository root, run:

```powershell
cd admin
npm.cmd ci
npm.cmd run dev
```

Open [the local admin login](http://127.0.0.1:3001/login) with an account separately provisioned on the isolated admin API. See [[15-Deployment-Plan]] for account provisioning, database grants, environment variables and startup.
## Restrictions
Use fictional participants and non-sensitive sample images for testing. Real judging, AI, winner publication, cloud changes and schema changes remain outside this approval.
## Acceptance and testing
Verify authorization and role restrictions, matching rows and photos, completed-only counts, signed-link refresh, and keyboard and responsive behavior. See [[14-Testing-Plan]] for results.
## Handoff
Request approval for the private Sydney run after local review. Ayyappan's module is optional. Scoring criteria, judging workflow, tie rules and publishing authority remain pending.


## 2026-12-04 — Members and weekly gallery

**Implemented — Awaiting Review.** Participant rows come from PostgreSQL. The authenticated detail shows approved profile fields, completed history, and completed and available weekly counts. The gallery defaults to the currently active configured week and retains explicit historical browsing. The existing photo authorization and short-lived S3 signing remain in force. Local checks use disposable PostgreSQL and offline storage. Authenticated Sydney verification is still pending a new private release and authorized access.


## 2026-12-05 — Permanent admin release preparation

**Implemented — Awaiting Review locally.** The admin build has an exact-origin HTTPS backend profile, server-only gateway authentication, a durable credential template and a separately pinned read-only Sydney role. The private localhost workflow still works. Company ingress, protected permanent credentials, systemd activation, and manual Vercel deployment remain pending. See [[15-Deployment-Plan]].

## 2026-12-05 — Standalone admin demonstration

**Implemented — Awaiting Review.** The explicit `demo` profile serves fictional participants, submission history, weekly gallery and licensed sample photographs through the same read-only admin routes. The integrated profile continues to require its existing real API and session. Follow [[15-Deployment-Plan]] to provision the chosen demo account and configure the manual Vercel deployment.

## 2026-12-05 — Future multi-judge access

The meeting requested creation of multiple judge accounts by authorized administrators, separate administrator and judge roles, and individual per-entry score recording by each judge. Judge account administration, permissions and score storage are pending approval. The current phase only changes the participant registration ID used in member and gallery views.

## 2026-12-05 — Role-based admin and judge workflow

The same admin application contains Judge Management, separate judge login, assigned-round Members and Gallery, review progress and Scoring. The server restricts pages and APIs by role, filters assigned rounds and omits participant contacts from judge reads. Admins manage accounts and rosters and see individual criteria, comments and averages. Judges edit only their own drafts and finalize independently. The standalone fixture mode remains available. RDS migration, hosted permissions and live cutover are pending their approval.


## 2026-12-07 -- Ten-point judge scoring and password visibility

Create Judge and Reset Password each start with both password fields masked. Use the eye button beside each field to reveal or hide only that field. Judge criteria, totals, submission details, and weekly averages use the ten-point scale. The admin frontend continues to use the existing integer-point API. Deploy the admin frontend only to apply the change.


## 2026-12-07 -- Weighted judge reviews implemented locally

Judge each criterion from 0 to 10 in 0.1 increments. The form shows the weights and the weighted score. Drafts may have missing marks and finalization requires all five values. Existing finalized scores remain locked and historical totals retain the same value. The local admin and judge services use the weighted-tenths-v1 backend. Hosted deployment requires the coordinated database, backend and frontend runbook.


## 2026-12-07 -- Participant tables and administrator handover

Participant tables begin with Registration ID and Participant Name. The Rio Hospital candidate can sign in alongside the existing administrator once the operator supplies approved credentials through the local protected prompt. Use the consolidated deployment runbook for separately approved hosted verification and replacement.

## 2026-12-12 — Official contact and draft saves

If a draft save returns HTTP 401, sign in from the new-tab link and retry in the original tab. Its fields are preserved. Without an active competition, a workflow lookup may return HTTP 404 while drafts remain independently manageable.

## 2026-12-12 — Shortlist confirmation and Rankings

Open the Rankings tab, choose the week and save the entries via Shortlist. Confirm & Publish verifies the stored selections and records approval and publication. If the API reports a changed limit, score or recommendation, review the refreshed rankings before confirming again.

## 2026-12-12 — Recovery and final UI corrections

Dashboard recovery lists official requests across competitions. For ambiguous historical matches, verify identity and select the matching registration before confirming your password. The Judges page retains round assignments and omits the duplicate score table. Winner publication can include names individually when consent is verified.

## 2026-12-12 — Admin winner contacts and layout

Open Final Winners for the selected competition to view Published Winner Certificates. Copy Number and WhatsApp use the winner’s registered phone. View Details opens the existing competition-scoped participant record. A stale certificate link is blocked if the publication changes.

## 2026-12-14 - Client revision phase 1 public landing page

Phase 2 impact from frontend inspection. competition-drafts.ts, client-workflow.ts workflowSchedule and round-schedule.ts manage configured windows. competition-entry.ts and client-workflow.ts must distinguish a fresh final submission from a published general-round shortlist reference. judging.ts scoreInput/rubric, weekly-scoring.ts and client-workflow.ts finalRanking and entry scoring are the current score paths. Keep historical score scale intact. client-workflow.ts shortlist and final endpoints own current publication, with legacy compatibility in event-results.ts. participant-results.ts and winner-certificate.ts consume publication entitlements. Update the staff views in admin/components/client-workflow.tsx, admin/lib/judging-scale.ts and the competitions page as part of Phase 2.

## 2026-12-14 - Phase 2 revised competition workflow

Implemented — Awaiting Review. Revised drafts configure general rounds, an exclusive final, judging and publication timestamps, final allowance, shortlist and prize counts. Admin can separately review and publish the final shortlist before assigning final prizes. Judges use the competition-specific rubric. Historical score and certificate access is preserved.
