# Current project progress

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

The two pre-commit blockers were resolved and the approved 46 paths were pushed to `rio/development` at `12582b3100bf66ad8976824301545927e45f2911`. Sydney Phase 1 is Implemented — Awaiting Review. The opt-in profile pins the Sydney RDS target and `rio_runtime`, requires trusted CA and hostname verification, and serves only loopback health and readiness. All 13 backend tests, Prisma validation, both TypeScript checks and builds, and frontend lint passed locally. Review the implementation and the proposed RDS privileges before separately approving deployment. See [[20-Approval-Gates]] and [[15-Deployment-Plan]].

Update relevant Obsidian documentation after every implementation task, bug fix, design change, approved requirement change, and technical decision. Update this file and append to [[21-Development-Log]] using actual evidence, even if work fails or is only partially completed. Record decisions and approved requirement changes in [[18-Decision-Log]]. Explicitly requested read-only inspections must not modify any files. Never mark a future phase approved without explicit user authorization.
