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

For local registration, use `rio_kolam` on `localhost`, `127.0.0.1` or `[::1]`. The guard maps `localhost` to IPv4, so specify `[::1]` explicitly for an IPv6-only installation. Set a custom local port in the URL if needed. Use the public schema and supported TLS options in the URL. Omit target or session overrides and clear alternate routing or replication variables before starting the local mode.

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
