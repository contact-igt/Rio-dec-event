# Current project progress

Last updated 2026-12-02. Phase 02 was reviewed and deployed on company Vercel per the user.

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

The user reports provisioning and verifying a Sydney EC2 host, private RDS PostgreSQL 17.12 and private S3 through the attached instance role. Sydney is the supervisor-approved temporary development region and Mumbai is the intended future region. The successful checks and sequential runbook are in [[15-Deployment-Plan]]. Commands are prepared and await approval. RDS application tables, deployment revision, Node installation/capacity, database roles and Prisma TLS, secrets, HTTPS, S3 SDK and private test mode remain pending. PostgreSQL remains local for local development.

The two pre-commit blockers are resolved and the correction is Implemented — Awaiting Review. Ignore coverage was hardened and the backend now pins the effective local PostgreSQL target. Six regression tests, Prisma validation, frontend strict lint, both TypeScript checks and both builds passed. The targeted scan of the 46 reviewed paths found no live credentials, private keys or actual participant data. The complete backend is ready for an explicit commit on `development` to the company `rio` repository when the user authorizes it. See the current [[21-Development-Log#Updated exact commit allowlist]]. Production registration and AWS deployment remain gated.

Update relevant Obsidian documentation after every implementation task, bug fix, design change, approved requirement change, and technical decision. Update this file and append to [[21-Development-Log]] using actual evidence, even if work fails or is only partially completed. Record decisions and approved requirement changes in [[18-Decision-Log]]. Explicitly requested read-only inspections must not modify any files. Never mark a future phase approved without explicit user authorization.
