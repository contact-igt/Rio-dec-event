# Phase 04 — Registration Backend
Local first-time participant registration is Accepted. See [[20-Approval-Gates]] for approval scope.
## Read first
AGENTS.md and relevant docs: 06-User-Workflow, 08-API-Specification, 09-Competition-Rules.
## Implementation
The existing form calls the local participant endpoint in [[08-API-Specification]]. Photos remain optional browser previews during the local registration test. The rules/consent checkbox and women-only eligibility attestation are required in local mode. The attestation is a self-declaration validated by the API. The existing database records consent time. Participant IDs are references only.
## Restrictions
AWS, public registration, verification/OTP, returning-participant authentication, uploads and weekly submissions remain gated. The local runtime uses only SELECT and INSERT on `public.participants`.
## Acceptance and testing
Check client/server validation, duplicate and concurrent registration, stored row, optional email, database and backend failure, desktop/mobile form and production-disabled behavior. Use synthetic data.

**Manual end-to-end review passed on 2026-12-02.** The user successfully submitted the local frontend form and confirmed the row in PostgreSQL's `public.participants` table through pgAdmin. See [[14-Testing-Plan]] for the verification record.

The separate Sydney synthetic registration entry point is Implemented — Awaiting Review. It uses a dedicated operator token and RDS role. EC2 rollout, access authorization, the test window, database grants and DBA cleanup remain Pending Approval. See [[15-Deployment-Plan]] for the manual runbook.

The success display correction replaces the small message below the cleared form with a focused confirmation in the same card. It shows the returned public ID only after insertion and removes the submit controls. See [[06-User-Workflow]] for the proposed, separately gated weekly workflow.
## Handoff
Report changed files, commands and actual test results, unresolved decisions and manual setup. Update progress; stop before next phase.

The user has provisioned and verified temporary Sydney infrastructure. Review [[15-Deployment-Plan]] before connecting the backend. The current registration gate binds to local development and cannot use a direct RDS endpoint. A private synthetic test requires a separately approved integration and access plan.

## Manual local verification

Start the API in PowerShell from the backend folder. Keep the existing ignored `.env` with `DATABASE_URL` for `rio_runtime`.

```powershell
Set-Location E:\RIOproject\backend
$env:NODE_ENV = 'development'
$env:ENABLE_LOCAL_REGISTRATION = 'true'
$env:FRONTEND_ORIGIN = 'http://127.0.0.1:3000'
$env:PORT = '4000'
npm.cmd run dev
```

Start the frontend in a separate PowerShell.

```powershell
Set-Location E:\RIOproject\frontend
$env:NEXT_PUBLIC_ENABLE_LOCAL_REGISTRATION = 'true'
$env:NEXT_PUBLIC_REGISTRATION_API_ORIGIN = 'http://127.0.0.1:4000'
npm.cmd run dev -- --port 3000
```

Open [local registration](http://127.0.0.1:3000/#registration). Use invented details, age 18 or above, and an unused synthetic number from the fictional `+1 202 555 0100–0199` range. Leave email blank to test omission. Check both declarations and select **Register participant**. The form displays the public ID only after insertion.

In pgAdmin, open Query Tool in local `rio_kolam` using an authorized account. Replace the placeholder with the displayed ID. This query returns no contact details.

```sql
SELECT public_id, age, email IS NULL AS email_omitted,
       consent_at IS NOT NULL AS consent_recorded, created_at
FROM public.participants
WHERE public_id = 'PASTE_PUBLIC_ID_HERE';
```

Stop both local servers with Ctrl+C. The opt-ins are shell-scoped. Production mode ignores them.


## 2026-12-04 — Protected members workflow

**Implemented — Awaiting Review.** Use the existing normalized mobile and participant record. First registration returns a private returning code and can be followed by the first two-photo entry. Returning fictional testers enter mobile and code and do not repeat the registration fields. Validate ages 18–60 inclusive. The isolated demo resolves the active database round and reports 2, 1, or 0 chances based on completed entries. Production registration and ownership verification remain gated. See [[08-API-Specification]] and [[15-Deployment-Plan]].


## 2026-12-04 — Consented Indian mobiles in the private demonstration

The operator-only, manual-lifecycle Sydney registration workflow accepts +91 or ten-digit Indian mobile input. The full form is visible by default, lookup runs automatically, and the private returning code still authorizes existing participants before chances and photo submission are available. Consent, age 18–60, exactly two photographs and two successful entries per round remain required. Public registration is still disabled. See [[14-Testing-Plan]] and [[15-Deployment-Plan]].

## 2026-12-05 — Phase 1 registration ID correction

The existing form and API show a single sequential registration ID across weeks. The new migration backfills historical references and retains a private alias for previously issued returning codes. UUID joins, weekly limits and photo objects remain intact. Validate the target separately before a coordinated application rollout. See [[05-Database-Schema]] and [[15-Deployment-Plan]].

## 2026-12-14 - Client revision phase 1 public landing page

Phase 2 impact from frontend inspection. private-photo-submissions.ts computes remaining slots and reserves slots [1,2], private-photo-routes.ts exposes the participant allowance and performs grant and upload validation, and private-website-adapter.ts verifies returning identity and proxies uploads. Reuse or adapt registration.ts and private-registration-server.ts for the existing per-competition identity and returning-code path. competition-entry.ts resolves open round ownership. Review the Submission participant/round/slot uniqueness in backend/prisma/schema.prisma for a concurrency-safe IST daily cap. Preserve retry idempotency and existing records. No deity or sacred-figure enforcement was found in backend/src or backend/prisma. Preserve the 5 MiB per-photo and 11 MiB multipart path across private-photo-routes.ts, bounded-photo-upload.ts, private-website-adapter.ts, the documented Nginx body limit and private-photo-storage.ts.

## 2026-12-14 - Phase 2 revised competition workflow

Implemented — Awaiting Review. Revised competitions enforce a single IST date key per participant and reuse the existing private returning code. The optional registration ID verifies a match with the authenticated participant. The final uses a separate round and accepts entries from published general-shortlist participants only. Historical competitions retain weekly limits.
