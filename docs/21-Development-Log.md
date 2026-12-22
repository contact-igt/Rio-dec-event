# Development log

Update relevant Obsidian documentation and append a dated entry here after every implementation task, bug fix, design change, approved requirement change, and technical decision. Keep [[17-Project-Progress]] current, and record decisions and approved requirement changes in [[18-Decision-Log]]. Preserve previous entries. Explicitly requested read-only inspections must not modify any files.

## 2026-11-30 — Planning revision
- Scope: Landing page only, including minimal frontend setup if needed.
- Work: Documentation revised; no application code written.
- Tests: Not run (documentation only).
- Review: Landing page authorized to implement; implementation not started.
- Next: Landing page only.

## Entry template
- Date/time:
- Authorized task:
- Changes and file paths:
- Commands and actual test/build results:
- Issues and blockers:
- Delivery status: Pending Approval / Approved for Implementation / In Progress / Implemented — Awaiting Review / Accepted / Blocked
- Next action (must respect approval register):

## 2026-11-30 — Documentation corrections
- Authorized task: Align documentation maintenance rules and clarify Phase 03 and Phase 04 ownership.
- Maintenance: Update relevant Obsidian documentation after implementation tasks, bug fixes, design changes, approved requirement changes, and technical decisions. Explicitly requested read-only inspections leave files untouched.
- Phase ownership: Phase 03 owns database schema design, relationships, and private cloud storage setup. Phase 04 owns registration API request and response schema finalization, backend implementation, and integration.
- Changed files: `AGENTS.md`, `docs/17-Project-Progress.md`, `docs/18-Decision-Log.md`, `docs/21-Development-Log.md`, `docs/08-API-Specification.md`, `docs/phases/Phase-03-Database-Storage.md`, and `docs/phases/Phase-04-Registration-Backend.md`.
- Verification: PowerShell `Get-Content`, `Test-Path`, and `Get-FileHash` checks passed for policy consistency, phase ownership and locks, Obsidian links in the edited files, and the expected changed files. Application tests were not run because the changes were documentation only.
- Review: Documentation corrections awaiting user review. Landing page implementation is not started. Approval remains limited to the landing page frontend and essential frontend setup.

## 2026-11-30 — Permanent project standards and campaign brief
- Updated AGENTS.md, Project Overview, SRS, Client Requirements, Database Schema, User Workflow, UI/UX Requirements, Competition Rules, Implementation Plan, Testing Plan, Decision Log and the Phase 02 brief before writing frontend code.
- Recorded the professional design, coding and commenting standards, the permanent vault workflow, and current campaign requirements. Kept the older planning details where still valid.
- Reviewed both reference websites and the Phase 02 approval scope. The standards update did not expand implementation authorization.

## 2026-11-30 — Implemented Phase 02 landing page
- Authorized scope: Essential frontend setup and the standalone public campaign interface. Delivery: Implemented — Awaiting Review. All other implementation phases remain pending approval.
- Created `.gitignore` and `frontend/package.json`, `package-lock.json`, `next.config.ts`, `tsconfig.json`, `eslint.config.mjs`, and `postcss.config.mjs`. Added the approved Next.js 16.4.6, React 19.3.1, TypeScript 5.9.3 and Tailwind CSS 4.3.5 stack, ESLint and framework configuration, type packages, and local Montserrat and Mulish font packages. The static export is in `frontend/out`, with no API routes.
- Added `frontend/app/page.tsx`, `layout.tsx`, `content.ts`, `globals.css`, `header.tsx`, `registration.tsx`, `weekly-winners.tsx`, and `optional-sections.tsx`. Added the official logo and three licensed photographs under `frontend/public/images`, credited on the page and in [[07-UI-UX-Requirements]].
- Implemented campaign hero and CTA, registration at right on desktop, responsive navigation, About, eligibility, participation steps, photograph instructions, rules, schedule and prize placeholders, winner tabs and empty states, FAQs, final CTA, and footer. Sponsor and previous competition gallery are prepared and hidden until approved.
- Registration: full name, father's or husband's name, age, WhatsApp number, optional email, locality, full address, two photos, and rules acceptance preview. Local checks cover required values, age 18 minimum, phone character format, email format, image MIME and browser decoding. No upper age cap, final file size or resolution rule, IDs, external requests, or simulated submission. Repeat preview uses the registered WhatsApp number and two images. Browser photo URLs are revoked when removed or replaced.
- Verified `npm.cmd run lint -- --max-warnings 0`, `npm.cmd run typecheck`, and `npm.cmd run build`. Next prerendered and exported the page. Used Playwright CLI with Chrome against the static build via `python -m http.server 3318 --bind 127.0.0.1 --directory out`. Tests passed at widths 1440, 1024, 768, 390 and 320 px. Verified CTA and keyboard navigation, required/optional fields, underage validation, local file type and broken-image feedback, photo selection/replacement/removal, repeat mode, FAQ, winner tabs, placeholders, hidden conditional sections, loaded images, internal links, and reduced motion. No page errors, form submissions, or external requests in the static interaction test. Reviewed desktop and mobile screenshots. Checked primary brand text and control contrast through calculated ratios. External social destination access can depend on the platform, and the links were taken from the official hospital footer. Browser QA was on Chrome.
- Updated AGENTS.md, README.md, FIRST-CODEX-PROMPT.md, and the Project Overview, SRS, Client Requirements, Database Schema, User Workflow, UI/UX Requirements, Competition Rules, Implementation Plan, Testing Plan, Project Progress, Decision Log, Known Issues, Approval Gates, Development Log and Phase 02 instructions. See [[02-Client-Requirements]] for the client checklist and [[19-Known-Issues]] for limitations.
- Next: Await user feedback or explicit acceptance. The page was not deployed.

## 2026-11-30 — Phase 02 landing page redesign

- Authorized task: Redesign the current standalone landing page. Preserve approved text, rules, branding, schedule, and empty states. All other phases remain locked.
- Created `frontend/app/registration-draft.tsx` and `frontend/public/images/margazhi-courtyard.webp`. Updated `page.tsx`, `registration.tsx`, `weekly-winners.tsx`, `content.ts` and `globals.css` under `frontend/app`. Reused the existing header, optional gallery and sponsor modules, dependencies, and stack.
- Layout: Full-width Kolam hero with navy CTA, desktop right-side form, side-by-side About and eligibility, horizontal participation steps, paired photo instructions and rules, navy weekly schedule, paired prizes and winners, compact FAQ, and a full closing registration section. Tightened the sticky header, footer, labels, controls and spacing. Removed the form introductions and repeated helper sentences while retaining accessible photograph instructions and the competition rules link.
- Registration: Both forms share required fields, native validation, optional email, minimum age 18, preview, replacement and removal. Unique IDs preserve accessible labels. Each mode shares an in-memory draft across locations. First-time and returning drafts remain separate and reset on reload. Submission is disabled.
- Visuals: Kept the original RIO logo, Montserrat and Mulish fonts, and the licensed About and closing photographs. Generated the people-free courtyard hero through built-in ImageGen, converted it to WebP, and credited it as decorative. Print-ready client artwork and two matching photo examples are still pending. Generated imagery never represents a real submission.
- Verification: `npm.cmd run lint -- --max-warnings 0`, `npm.cmd run typecheck` and `npm.cmd run build` all passed. Chrome Playwright checks used the static build served with `python -m http.server 3319 --bind 127.0.0.1 --directory out`. At widths 1440, 1024, 820, 768, 390 and 320 px, both forms had correct placement and the page had no horizontal overflow. Verified navy CTAs, fonts, images, header and keyboard navigation, FAQ, winners, placeholders, accessible labels, unique IDs, internal links, validation, cross-form draft and photo synchronization, mode separation, reload reset, and no external or submission requests.
- Screenshots: `output/playwright/rio-redesign-1440.png` and `output/playwright/rio-redesign-390.png`. Reviewed both sizes.
- Updated `AGENTS.md`, `docs/07-UI-UX-Requirements.md`, `docs/17-Project-Progress.md`, `docs/18-Decision-Log.md`, `docs/19-Known-Issues.md`, `docs/20-Approval-Gates.md`, `docs/21-Development-Log.md` and `docs/phases/Phase-02-Landing-Page.md`.
- Delivery: Implemented — Awaiting Review. Missing client assets and confirmations are in [[02-Client-Requirements]]. The next action is user review of this local redesign.

## 2026-12-02 — Supervisor feedback on hero registration
- Authorized change: Removed the hero form and retained the closing form. Expanded the existing artwork across the hero and kept the heading, description, facts and navy CTA.
- Changed files: `frontend/app/page.tsx`, `frontend/app/globals.css`, `frontend/app/registration.tsx`, `docs/07-UI-UX-Requirements.md`, `docs/14-Testing-Plan.md`, `docs/17-Project-Progress.md`, `docs/18-Decision-Log.md`, `docs/19-Known-Issues.md`, `docs/20-Approval-Gates.md`, `docs/21-Development-Log.md` and `docs/phases/Phase-02-Landing-Page.md`.
- Checks: Strict lint, TypeScript typecheck and static production build passed. Chrome at 1440, 820 and 390 px confirmed one closing form, no hero form or overflow, three registration CTAs, hero image loading, local photo preview/removal, returning UI and disabled submission.
- Screenshots: `output/playwright/rio-single-form-desktop.png` and `output/playwright/rio-single-form-mobile.png`.
- Review: Implemented — Awaiting Review. Future phases remain pending approval.

## 2026-12-02 — Hero artwork positioning
- Authorized change: Adjusted only the existing hero artwork crop with a moderate zoom and slight rightward shift. This makes the Kolam larger on the right and reduces excess far-right floor without changing the image, hero height, content, typography, highlights, CTA or left gradient.
- Changed files: `frontend/app/globals.css`, `docs/07-UI-UX-Requirements.md`, `docs/17-Project-Progress.md`, `docs/18-Decision-Log.md`, `docs/20-Approval-Gates.md`, `docs/21-Development-Log.md` and `docs/phases/Phase-02-Landing-Page.md`.
- Checks: `npm.cmd run lint -- --max-warnings 0`, `npm.cmd run typecheck` and `npm.cmd run build` passed. Chrome at 1440, 820 and 390 px confirmed the responsive crop and no horizontal overflow. Screenshots: `output/playwright/rio-hero-position-desktop.png`, `output/playwright/rio-hero-position-tablet.png` and `output/playwright/rio-hero-position-mobile.png`.
- Review: Implemented — Awaiting Review. No other section or functionality changed, and future phases remain pending approval.

## 2026-12-02 — Tighter hero framing

- Refined the crop in `frontend/app/globals.css` to bring the Kolam closer to the right edge. The desktop, tablet and mobile crops scale the same asset by 1.19, 1.13 and 1.14 respectively.
- Strict lint and `npm.cmd run build` passed. The build included TypeScript. Playwright verified image coverage and zero horizontal overflow at 1440, 820, 768, 390 and 320 px. Reviewed `output/playwright/rio-hero-framing-1440.png`, `rio-hero-framing-820.png` and `rio-hero-framing-390.png`.
- Delivery is Implemented — Awaiting Review.

## 2026-12-02 — Local Phase 03 foundation

- The user reports Phase 02 review and Vercel release and confirms Amazon RDS PostgreSQL and private S3 as production targets. The existing local PostgreSQL 17 and `rio_kolam` setup were reported by the user. Local files are the development storage plan.
- Reviewed AGENTS, README, the current approval and handoff records, database/registration requirements, infrastructure references and the frontend registration fields. Updated AGENTS, README, the first prompt, and affected vault requirements, architecture, security, phase and progress records. The competition rules and frontend code were preserved.
- Added `backend/src/{app,server}.ts`, `backend/prisma.config.ts`, `backend/prisma/schema.prisma`, `backend/prisma/migrations/20261202000000_initial_core/migration.sql`, migration lock, environment template, ignore rules, TypeScript settings and npm manifest/lock. The four models cover participants, rounds, submissions and private image metadata. SQL adds checks for minimum age, normalized number syntax, valid round boundaries, two unique slots, submission timestamps and positive image sizes.
- Installed on Node 24.18.0. Direct runtime packages are Express 5.3.0, CORS 2.8.6, dotenv 17.4.2, Prisma Client and PostgreSQL adapter 7.10.1, and pg 8.23.1. Dev packages are Prisma CLI 7.10.1, TypeScript 5.9.3, tsx 4.23.15, and Node/Express/CORS types 24.19.4/5.0.6/2.8.19. Overrode Prisma's transitive `effect` to 3.22.6 after the initial audit reported three high-severity entries for one advisory and its dependents. The repeat audit and `npm.cmd ci` reported zero vulnerabilities.
- Passed `npm.cmd run prisma:validate`, Prisma Client generation, `npm.cmd run typecheck`, and `npm.cmd run build`. Started the compiled Express server with Node. HTTP checks confirmed 200 health, safe 503 readiness with missing and unreachable database configurations, exact local CORS allowlist behavior, disabled default production CORS, and absent registration route. Git ignore checks passed and `git diff HEAD -- frontend` was empty.
- Prisma diff returned no SQL on this host, so the draft was written against the validated Prisma schema. Migration execution and positive database readiness are pending. No AWS access or provisioning occurred. See [[phases/Phase-03-Database-Storage]] for the next manual steps. Foundation delivery is Implemented — Awaiting Review.

## 2026-12-02 — Read-only migration preflight

- The developer created the two roles and configured the ignored runtime environment. `GET /api/ready` returned HTTP 200 with `{"status":"ready"}`. A separate `pg` connection verified PostgreSQL 17.12, `rio_kolam`, current role `rio_runtime`, and a read-only transaction.
- Checked effective privileges with PostgreSQL catalog functions. Both roles can log in, connect to the database and use `public`. Only `rio_migrator` can create in `public`. Neither role has elevated attributes or other role memberships. The migration-role password was not used.
- Catalog inspection found no non-system relations or types, no search-path overrides for the migration role/database and no enabled event triggers. No migration ledger or colliding tables, indexes or enums were present.
- `npm.cmd run prisma:validate`, `npm.cmd exec -- prisma migrate deploy --help` and the installed schema engine's version check succeeded. Static review matched types, nullability, keys, foreign keys, and indexes to the four Prisma models, with SQL checks for age, normalized WhatsApp, round boundaries, submission state and slots, and image sizes. Requiring both photos at finalization remains Phase 04 work.
- Updated the Phase 03 runbook and synchronized progress, decisions, known issues and approval status. Migration remains unapplied and pending explicit approval.

## 2026-12-02 — Final local database verification

- The user reported migrator password authentication, application of `20261202000000_initial_core`, pgAdmin status verification and removal of the temporary migration URL.
- Connected to PostgreSQL 17.12 as `rio_runtime` in a read-only transaction. Found all four application tables and the ledger under `rio_migrator` ownership. Matched 37 application columns, four primary keys, seven unique constraints, three foreign keys, seven checks, three enums and 12 indexes to the Prisma schema and SQL. Ledger metadata is verified. The runtime lacks row access, so ledger status is attributed to the user.
- Verified role definitions, effective table/column privileges and lack of runtime DDL. Documented proposed Phase 04 grants and an owner-only read-only ledger query.
- `npm.cmd run typecheck` and `npm.cmd run build` passed. The initial port 4000 probe found no listener. A temporary process from the compiled build returned HTTP 200 for both `/api/health` and `/api/ready` before stopping. Git ignore, tracked-path and available history checks found no private dotenv paths in Git. The frontend status was clean.
- Updated the stack, database schema, security, testing, deployment, resources, project records and Phase 03 runbook. AWS access was reported received. Account allocation, permissions, region, network and budget remain pending. The local foundation remains Implemented — Awaiting Review.

## 2026-12-02 — Phase 04 local registration

- Added `backend/src/registration.ts` and updated `backend/src/app.ts`, `backend/src/server.ts`, both environment templates and the root ignore rule. Connected the existing `frontend/app/registration.tsx` form. The endpoint accepts JSON and saves only participant data. Local mode requires consent and an eligibility self-attestation. Photos remain optional previews. No dependencies, migrations or grants were added.
- Read-only role check confirmed `rio_runtime` on `rio_kolam` with SELECT/INSERT and without UPDATE/DELETE on participants. Environment files remain ignored. Local development requires both opt-ins and the exact browser Origin. Production disables the form and omits the route even with opt-ins set.
- Direct API tests covered all required fields, age 17 and non-integer rejection, invalid WhatsApp/email, missing rules consent and eligibility, invalid JSON and content type, payload size and origin rejection. A formatted and normalized submission raced: one 201 and one 409 with one database row. That synthetic row used age 61 and a provided email, ID `RIO-f030b93d-ca6a-4c33-b60a-8e2db3d08f99`. A separate test confirmed safe 503 on database outage, no failed-request rows, 404 for production and listing, and 429 rate limiting.
- Playwright verified the local form at 1440 and 390 px without horizontal overflow, required fields, an unreachable API message, loading protection, mobile success, desktop duplicate feedback and disabled returning and production forms. Read-only SQL confirmed the browser-created row `RIO-65071208-09b3-447b-9d97-d398f9266b39`, age 18, optional email NULL, recorded consent and exact normalized fields.
- Frontend `npm.cmd run lint -- --max-warnings 0`, frontend/backend `npm.cmd run typecheck` and `npm.cmd run build` passed. Checked the compiled static frontend with local opt-in variables present at build time. The first production API smoke attempt used a non-production HTTP frontend origin and was rejected during configuration. The corrected production probe passed with no registration route.
- Updated the Phase 04 runbook, API contract, UI/UX notes and Obsidian project records. Local flow is Implemented — Awaiting Review. AWS permissions, allocation, region, network and budget remain pending.

## 2026-12-02 — Phase 04 manual registration review

- The user manually submitted a registration through the local frontend and verified the resulting row in PostgreSQL's `public.participants` table using pgAdmin. Manual end-to-end verification passed. Local registration is Accepted.
- Updated Project Progress, Testing Plan, the Phase 04 runbook, Decision Log, Approval Gates and Deployment Plan. This was a documentation update based on the user's test result.
- Next step is prerequisite review for Amazon RDS PostgreSQL and private S3. Provisioning and integration require confirmed prerequisites and separate approval.

## 2026-12-02 — Local registration success confirmation

- The user confirmed that manual registration succeeded and the participant row was visible in PostgreSQL through pgAdmin. The API already returned HTTP 201 with the public participant ID after insertion. The existing frontend showed success in a small status line below the cleared form without moving focus or scrolling.
- Updated `frontend/app/registration.tsx` and `frontend/app/globals.css` to replace the form with a focused, responsive receipt containing the thank-you heading, success message, exact returned ID and retention reminder. Kept the client submit lock closed after success and retained database duplicate protection.
- Strict frontend lint (`npm.cmd run lint -- --max-warnings 0`), `npm.cmd run typecheck` and `npm.cmd run build` passed. Playwright exercised real inserts at 1440 and 390 px and verified exact response ID, focus, viewport visibility and one POST per successful submission. Read-only PostgreSQL queries verified the two synthetic rows. The ID wrapped at 320 px. Retry after reload returned 409 without showing the receipt. The production build kept the form disabled, and the production backend returned 404 for registration with the local flag set.
- Updated UI/UX, user workflow, testing, phase, progress, decisions and approvals. The proposed verification and separate weekly photo entry flow remains documentation only. Correction is Implemented — Awaiting Review.

## 2026-12-02 — AWS infrastructure verification handoff

- Recorded the user's Sydney EC2 health and SSH checks, TLS certificate and hostname verified RDS administrator login, and STS role authentication plus private S3 upload/read/delete with test cleanup. RDS application tables remain pending. Mumbai is the intended future region.
- Read the local server, registration, Prisma, package and environment files. `git ls-tree --name-only HEAD -- backend frontend` listed only the frontend. `git ls-files -- backend` returned no tracked backend files. The API and frontend registration guards require local development and cannot be enabled on AWS by changing the existing flags alone.
- Updated the AWS deployment runbook, architecture, technology stack, resources, phase handoffs, verification and project records. Prepared commands for role setup, secure TLS, migration, host setup, service and HTTPS, storage SDK preparation and restricted testing. These are review steps, not execution evidence. No remote commands, builds, migrations, application changes or deployments were performed for this documentation task.
- Local checks passed for documentation whitespace, all 12 Bash blocks parsed without execution, and migration URL password encoding with a synthetic value.

## 2026-12-02 — Pre-commit security and code review

- Reviewed the 44 modified or untracked commit candidates. Confirmed `development`, confirmed the local `rio` URL names `contact-igt/Rio-dec-event`, and found an empty staging area. The Development Log is tracked, modified and outside ignore rules. The other remote was not used.
- A targeted content scan found no credentials or actual participant data in these candidates. The matched database URLs were commented placeholders. The logged participant references and phone example were synthetic. The frontend template contains only a loopback default and disabled flag. Both lockfiles use the npm registry and include integrity values for resolved packages.
- Ignore probes confirmed dotenv, backend generated client/build, frontend output, scoped private uploads and Playwright files are excluded. Common AWS credentials, SSH and deployment keys, root dependency and artifact directories, and generic SQL dump names are uncovered. The Git ignore file is withheld pending review.
- Reviewed the transactional initial SQL, four Prisma models, database constraints, separate migration config, loopback listener, registration guards, input bounds, duplicate handling and no-store responses. Migration bytes match the recorded local preflight SHA-256. Existing driver source confirms that host and user query overrides may differ from the URL authority tested by the local registration guard. Startup code is withheld pending an approved correction.
- Backend `npm.cmd run prisma:validate`, `npm.cmd run typecheck` and `npm.cmd run build` passed, including Prisma Client generation. Frontend `npm.cmd run lint -- --max-warnings 0`, `npm.cmd run typecheck` and `npm.cmd run build` passed. Verified a disabled submit button in the static production HTML, and checked modified Obsidian links and Git whitespace. Builds used existing installed dependencies. No live advisory audit, database connections, registration requests, migrations, remote operations or staging were performed.

### Exact reviewed commit allowlist

This is the historical 42-path list before the fixes. See [[#Updated exact commit allowlist]] for the latest review.

```text
AGENTS.md
FIRST-CODEX-PROMPT.md
README.md
docs/00-Project-Overview.md
docs/01-SRS.md
docs/02-Client-Requirements.md
docs/03-Technology-Stack.md
docs/04-System-Architecture.md
docs/05-Database-Schema.md
docs/06-User-Workflow.md
docs/07-UI-UX-Requirements.md
docs/08-API-Specification.md
docs/09-Competition-Rules.md
docs/10-AI-Integration.md
docs/11-Automation-Workflow.md
docs/12-Security-Requirements.md
docs/13-Implementation-Plan.md
docs/14-Testing-Plan.md
docs/15-Deployment-Plan.md
docs/16-Resource-Requirements.md
docs/17-Project-Progress.md
docs/18-Decision-Log.md
docs/19-Known-Issues.md
docs/20-Approval-Gates.md
docs/21-Development-Log.md
docs/phases/Phase-02-Landing-Page.md
docs/phases/Phase-03-Database-Storage.md
docs/phases/Phase-04-Registration-Backend.md
frontend/app/globals.css
frontend/app/registration.tsx
backend/.env.example
backend/.gitignore
backend/package-lock.json
backend/package.json
backend/prisma.config.ts
backend/prisma/migrations/20261202000000_initial_core/migration.sql
backend/prisma/migrations/migration_lock.toml
backend/prisma/schema.prisma
backend/src/app.ts
backend/src/registration.ts
backend/tsconfig.json
frontend/.env.example
```

## 2026-12-02 — Pre-commit blockers resolved

- Hardened `.gitignore` for common AWS credentials, SSH/deploy keys, environment secrets, database exports, private files and generated/test output. Passed 42 exclusion and 12 preservation probes. Neither environment template nor the Prisma schema and initial migration was excluded.
- Updated `backend/src/server.ts` to use `backend/src/local-registration-db.ts` only when local registration is opted in. The helper pins the effective loopback host, port, runtime user, database and session options and rejects target-changing URL parameters and alternate routing variables. Added `backend/test/local-registration-db.test.mjs` and the `npm test` script. No new packages.
- Six connection-configuration regressions passed without database connections. Prisma validation, client generation, both TypeScript checks, both builds and frontend strict lint passed. Static production HTML kept the submit button disabled. A temporary production-mode loopback server with a blank database configuration returned liveness 200 and registration 404 to a bodyless route probe.
- Rechecked migration bytes against the recorded SHA-256, Git status, ignore coverage and all 46 candidates. The targeted scan found no actual credentials, private keys or participant data. The branch is `development`, the `rio` URL matches the company repository and the staging area is empty.
- Both blockers are resolved. The complete backend is ready for commit review. No AWS access, database migrations, registration submissions, staging, commits or pushes occurred.

### Updated exact commit allowlist

These 46 paths are the current commit candidates for the company repository. This list records the review outcome.

```text
.gitignore
AGENTS.md
FIRST-CODEX-PROMPT.md
README.md
backend/.env.example
backend/.gitignore
backend/package-lock.json
backend/package.json
backend/prisma.config.ts
backend/prisma/migrations/20261202000000_initial_core/migration.sql
backend/prisma/migrations/migration_lock.toml
backend/prisma/schema.prisma
backend/src/app.ts
backend/src/local-registration-db.ts
backend/src/registration.ts
backend/src/server.ts
backend/test/local-registration-db.test.mjs
backend/tsconfig.json
docs/00-Project-Overview.md
docs/01-SRS.md
docs/02-Client-Requirements.md
docs/03-Technology-Stack.md
docs/04-System-Architecture.md
docs/05-Database-Schema.md
docs/06-User-Workflow.md
docs/07-UI-UX-Requirements.md
docs/08-API-Specification.md
docs/09-Competition-Rules.md
docs/10-AI-Integration.md
docs/11-Automation-Workflow.md
docs/12-Security-Requirements.md
docs/13-Implementation-Plan.md
docs/14-Testing-Plan.md
docs/15-Deployment-Plan.md
docs/16-Resource-Requirements.md
docs/17-Project-Progress.md
docs/18-Decision-Log.md
docs/19-Known-Issues.md
docs/20-Approval-Gates.md
docs/21-Development-Log.md
docs/phases/Phase-02-Landing-Page.md
docs/phases/Phase-03-Database-Storage.md
docs/phases/Phase-04-Registration-Backend.md
frontend/.env.example
frontend/app/globals.css
frontend/app/registration.tsx
```

## 2026-12-03 — Secure Sydney RDS integration preparation

- Recorded the user's EC2 software, swap, security updates, SSH rule recovery, reviewed checkout, dependency installation, Prisma generation, build and six passing regressions. Recorded both TLS role logins, P1011 resolution, Prisma negative and positive CA checks, OpenSSL hostname evidence, applied initial migration, the four empty tables and migration ledger, runtime grants and denies, credential cleanup and previous role-based S3 connectivity.
- Inspected backend startup, local target validation, Prisma configuration, registration queries, environment defaults and regression tests. Prepared a structured RDS profile with explicit role and TLS, suggested least-privilege grants, a disabled-by-default private test plan, planned regression coverage and exact gated service setup.
- Updated the deployment, security, testing, progress, decision, issues, approval and database phase records. Review is pending. No application code, remote commands, database access, builds, migrations, deployments, commits or pushes were performed in this preparation step.
- Local documentation whitespace checks passed and all 14 Bash examples parsed without execution. The pre-existing edit in the Phase 04 runbook was preserved.

## 2026-12-03 — Sydney RDS Phase 1 implementation

- Added `backend/src/backend-config.ts`, wired it into `backend/src/server.ts`, and updated the placeholder-only `backend/.env.example`. The RDS profile validates the Sydney instance DNS name, fixes the target database and runtime role, uses the configured CA file and driver's hostname verification, rejects target or TLS overrides, and serves only health/readiness on loopback. The existing local registration guard stays in place.
- Added `backend/test/backend-config.test.mjs`. All 13 backend tests passed, including a real loopback TLS fixture with valid and invalid certificate/hostname cases. Health/readiness and registration gating tests used a stub and a bodyless route probe. No database connection or registration data was used.
- Passed backend `npm.cmd run prisma:validate`, `npm.cmd run typecheck` and `npm.cmd run build`, plus frontend strict lint, typecheck and build. The applied migration checksum is unchanged.
- Updated the review records and exact DBA and deployment instructions in [[15-Deployment-Plan]]. No remote commands, grants, migrations, deployments, commits or pushes occurred. Phase 1 is Implemented — Awaiting Review.

## 2026-12-03 — Sydney EC2 and RDS private health-only deployment verified

- The user confirmed deployment of `fb1b16a2bda2624a63b502a23635182336565b02` in temporary Sydney development. The backend build and all 13 security regression tests passed on EC2.
- The user verified that `rio_runtime` retains database CONNECT and schema USAGE. Application table CRUD, schema CREATE and Prisma migration ledger access were denied.
- The service environment, root-managed regional RDS CA, root-owned release directory and active symlink under `/opt/rio-kolam` were configured. The enabled and running `rio-kolam-backend.service` runs as unprivileged `rio-kolam` with `/usr/bin/node`. Systemd `LoadCredential` delivers the runtime password from a protected root-owned file with mode 0600.
- The service listens exclusively on `127.0.0.1:4000`. `GET /api/health` returned `{"status":"ok"}`, `GET /api/ready` returned `{"status":"ready"}` against RDS, and `POST /api/registrations` returned HTTP 404.
- Updated the existing deployment, infrastructure, database phase, security, testing, progress, decisions, issues and approval notes. Corrected the Node path in the systemd example. This documentation update used the user's deployment evidence. No remote commands or application changes were performed. Private registration testing, public backend deployment, frontend API integration and S3 application integration remain gated.
- Local `git diff --check` passed. All 13 Bash examples in the deployment plan passed `bash -n` without execution.

## 2026-12-03 — Private Sydney registration test plan

- Reviewed the PostgreSQL configuration, Prisma schema and initial migration, registration route and RDS health-only rollout. The current RDS entry point does not mount registration.
- Updated [[15-Deployment-Plan]] with the proposed separate service, SSH and token controls, minimum column grants, and exact-row cleanup. Added the manual acceptance matrix in [[14-Testing-Plan]] and updated the approval, progress and decision records.
- Planning only. No code or cloud changes, test requests, database access or migrations. Implementation and test execution are Pending Approval.
- Local `git diff --check` passed. All 13 deployment Bash examples passed `bash -n` without execution.

## 2026-12-03 — Isolated private Sydney registration implementation

- Added `backend/src/private-registration-server.ts` and a test-only Sydney RDS identity in `backend/src/backend-config.ts`. The private entry point is disabled by default, binds only to loopback port 4001, requires a file-backed operator bearer token before parsing, caps the request and permits only fixed synthetic values and configured fictional numbers. `backend/src/registration.ts` retains shared validation, normalization, Prisma insert and duplicate lookup. The existing port 4000 entry point and deployment were preserved.
- Updated the placeholder environment example and expanded backend tests. Ran `npm.cmd test` with `RIO_PRIVATE_TEST_PG_BIN` set to the installed PostgreSQL 17 binaries. All 17 passed. The disposable cluster verified persisted HTTP 201 results, duplicate 409 under normalized and concurrent requests, invalid fields, and permission denials. Prisma emitted INSERT with all 12 participant columns, including `created_at`, and required SELECT on `id`, `public_id` and `whatsapp`. No shared or RDS database was used.
- Passed `npm.cmd run prisma:validate`, `npm.cmd run typecheck` and `npm.cmd run build`. Running the compiled private entry point without opt-in configuration exited with status 1 as expected. The migration, frontend and port 4000 server entry point are unchanged.
- Updated the existing deployment runbook, test matrix, project progress, decisions, known issues, Phase 04 and approval gates. Status is Implemented — Awaiting Review. EC2 rollout, operator authorization, test window, RDS grants, cloud testing and cleanup ownership remain pending.
- `git diff --check` and syntax checks of all 19 runbook Bash examples passed. An early Windows launcher timeout left a disposable PostgreSQL directory in the local temp area. The server was stopped, and the command to remove that directory was rejected by automatic review.

## 2026-12-03 — Private operator token deadline correction

- Fixed the P2 finding in the private entry point. It requires an absolute UTC deadline at startup and rejects authenticated requests at or after expiry. A second check after parsing keeps late requests from reaching registration persistence. The runbook aligns the deadline with PostgreSQL `VALID UNTIL` and retains the systemd runtime limit. The port 4000 entry point, frontend and migration are unchanged.
- All 18 backend tests passed with disposable PostgreSQL enabled. Prisma validation, backend and frontend TypeScript checks and production builds, and all 19 runbook Bash syntax checks passed. The deadline is covered at startup, just before expiry, exactly at expiry, after expiry and when a request body arrives across the deadline.
- Cloud rollout, operator authorization, the test window, RDS grants, cloud testing and cleanup ownership remain Pending Approval. The leftover disposable PostgreSQL directory was left untouched.

## 2026-12-03 — Private Sydney EC2 preparation checkpoint

- User-reported results: release `d41262851f24695fd02e68cacffbc61f6694f680` pulled and built on EC2, 17 tests passed and one skipped, and the temporary RDS role was prepared with its minimum column grants and login disabled. The build, tests and SQL grants were not repeated.
- Used the existing authorized SSH configuration in batch mode to run `systemctl is-active`, `systemctl show`, `ss`, `curl`, `stat` and `node --check`. Port 4000 was the only listener on the two application ports and bound to `127.0.0.1`. Health/readiness returned HTTP 200 and the bodyless registration probe returned 404. The root-owned release directory, compiled entry point, runtime dependencies and package manifest were present. The private unit was not loaded and the private account and active-release symlink were absent.
- The initial SSH probe reported a Bash end-of-input error at its last check. A second read-only probe completed successfully and confirmed the CA and release parent ownership, compiled deadline guard and absent private symlink. The protected configuration directory was not visible to the unprivileged SSH user.
- Stopped at the release pointer and service account because they require EC2 owner elevation. No remote changes, secret reads or cloud registration tests occurred. The operator, UTC window, RDS login activation and cleanup ownership are pending explicit approval.

## 2026-12-03 — Private EC2 preparation permission check

- Confirmed the existing authorized EC2 SSH session and checked sudo eligibility with `sudo -n -l /bin/bash -s`. The read-only permission query passed. Requested the required terminal confirmation before executing the elevated batch.
- The private-only preparation batch passed local `bash -n`. It stages a disabled service environment and empty protected files and checks ownership, certificate access, unit syntax and service isolation. No elevated command was executed and no remote files, credentials, services, SSH settings or RDS roles were changed.

## 2026-12-03 — Private EC2 release and unit staged

- With confirmed sudo access over the existing authorized SSH configuration, created and verified the root-owned release symlink, the dedicated unprivileged nologin account, the mode-0700 config directory, the mode-0600 files and the root-owned mode-0644 systemd unit. The environment is disabled, the credential and fixture files are empty, and the RDS host and deadline are unset.
- Verified the private account can read the root-managed regional CA and the compiled entry point. `systemd-analyze verify` passed and the SSH batch exited 0. The private service was left stopped with no port 4001 listener. The port 4000 service PID stayed unchanged. There was no daemon reload, credential entry, RDS connection or change, SSH policy change or service startup. The existing release and build were reused.
- The owner now enters the two credentials manually through the approved vault workflow. The demonstration priority is registration data in RDS, private S3 photo storage and an operator-only preview. Activation approvals and the S3 and preview implementation approvals remain pending.

## 2026-12-03 — Credential permissions verified and synthetic fixtures staged

- The owner reported secure credential entry and successful token-format validation. SSH verified that both credential files are regular, nonempty, root-owned with mode 0600, inside the root-owned mode-0700 directory. No credential contents were read or printed.
- Staged two reserved fictional WhatsApp fixtures in the root-owned mode-0600 fixture file. The SSH batch exited 0. It verified registration remained disabled, the private service was inactive, port 4001 had no listener, and the port 4000 PID was unchanged. No RDS commands or SSH access changes were executed.
- Confirmed the SSH service was active, its existing configuration passed `sshd -t`, and the private operator drop-in was absent. The drop-in directory is already included by the SSH configuration.
- Requested the named operator and approved SSH source and key, UTC test window, explicit temporary RDS login activation approval, and DBA cleanup owner. Check for RDS fixture collisions before running any registration requests. Prepare the S3 and private preview phase after registration testing and separate scope approval.

## 2026-12-03 — Restricted operator preparation and RDS preflight

- Used the existing SSH session to observe the source address on EC2. Staged the dedicated `rio-kolam-operator` account with a locked password and nologin shell, without enrolling a key.
- Created the root-owned, mode-0600 pending SSH policy outside the active include path. `sshd -t` and effective-config checks with `sshd -T` passed for the observed source. The proposed policy permits only local TCP forwarding to `127.0.0.1:4001`, requires a dedicated public key, and denies shells and other forwarding. SSH was not reloaded. Port 4001 stayed closed and the port 4000 service PID stayed unchanged.
- Proposed 06:30–07:00 UTC on 2026-12-03, conditional on completing and approving all preflight checks before the window opens. Documented the manual passphrase-protected key step and read-only collision query for the two fictional fixtures over the authorized `rio_admin` TLS path. No DBA credentials were handled and the collision query, login activation, registration requests and cleanup were not executed.

## 2026-12-03 — Operator key preparation and demonstration revision

- Reverified the authorized SSH source from EC2. The first probe failed due to shell quoting. The corrected probe confirmed the source matched the previously observed address, the port 4000 unit was active and port 4001 had no listener. The private SSH policy remains inactive.
- Started local OpenSSH generation for the dedicated passphrase-protected operator key. The user enters the passphrase directly at the masked prompt. Key enrollment, the masked `rio_admin` RDS preflight and the fresh 30-minute window remain pending. The user will perform authorized DBA verification and scoped cleanup.
- Revised the demonstration scope to private S3 photo upload and website registration form integration after the isolated registration test. Demonstrate participant details in pgAdmin and images in the AWS S3 console. The participant preview page and admin dashboard are deferred. No application code or cloud access policy was changed.

## 2026-12-03 — RDS preflight confirmed and exposed operator token invalidated

- The DBA reported TLS verified through existing `rio_admin` authentication, zero fixture collisions and the temporary login disabled. No password reset was performed. Did not rerun the completed DBA preflight.
- Verified the new local Ed25519 operator key is passphrase-protected. Staged its public key only in the root-owned, mode-0600 pending file outside active SSH authorization. No SSH reload or operator access activation occurred.
- With the private service stopped, invalidated the exposed operator token by clearing its existing root-owned mode-0600 file. Verified the file was empty, port 4001 was closed and the port 4000 service PID stayed unchanged. Opened and verified the masked EC2 prompt is awaiting a fresh token from the vault. No token value was read into chat or logged.
- The first masked session ended without writing a replacement. Verified the file was still empty and reopened the masked EC2 prompt with a five-minute timeout. Replacement remains pending secure owner entry.
- Proposed a fresh 06:40–07:10 UTC window on 2026-12-03, subject to successful token rotation, restricted access checks and explicit approval to enable the temporary login. No cloud registration requests or cleanup were executed.

## 2026-12-03 — Operator token format investigation

- Ran 10 synthetic cases against the deployed application validator and the prior shell wrapper. Both accepted canonical base64url with one LF. The application also accepted canonical input with no newline or one CRLF, which the wrapper rejected because it required a 44-byte file. Padding, ordinary Base64, hex, a BOM, extra whitespace and noncanonical final bits were rejected. The rejected real inputs were discarded, so the exact cause of those submissions was not determined.
- Verified the live token file remains empty and root-owned with mode 0600, the private listener is stopped, and the port 4000 service PID is unchanged. Prepared a cryptographic generation procedure for use after confirmation of an approved delivery channel. No real token was generated or displayed during diagnostics, and authentication was unchanged.

## 2026-12-03 — Replacement token installed and memory-only delivery verified

- Using the confirmed EC2 sudo access, generated 32 bytes with Node.js `randomBytes` and installed the token atomically in the existing protected credential file. Verified 43 unpadded base64url characters, exactly one LF, 32 decoded bytes and root:root mode 0600. No token value was printed or logged.
- Verified the exact installed credential could be delivered through the existing authorized SSH connection into client process memory. Checked its canonical format and decoded length and cleared the temporary client variables without writing a local copy. The existing deadline and application validation were preserved.
- Confirmed port 4001 had no listener and the port 4000 PID stayed unchanged. Did not repeat fixture or RDS preflight checks. Proposed 07:15–07:45 UTC on 2026-12-03, subject to restricted SSH readiness, explicit confirmation and DBA login activation. No registration writes, RDS verification or cleanup took place.

## 2026-12-03 — Approved window staged, DBA authentication pending

- The user confirmed temporary restricted access, test-role activation and scoped testing/cleanup for 07:15–07:45 UTC. Verified the window was still ahead. Staged the inactive public key entry with the existing source restriction, the single loopback forwarding destination and expiry at 07:45 UTC. Staged the Sydney RDS host and the same absolute deadline in the private environment while its opt-in stayed false.
- Simulated placement of the restricted policy in the host's actual SSH include order and passed `sshd -t`. No active SSH policy, listener or port 4000 service change occurred.
- Attempted only the approved read-only collision check using TLS with hostname verification and noninteractive `psql` as `rio_admin`. It reported that a password was required. Opened the owner-controlled masked DBA terminal for the preflight. No password was handled by the agent and no database writes, login activation, registration requests or cleanup occurred.
- A separate metadata check observed an established interactive `psql` connection. The DBA's fresh collision count, TLS flag and login-state result still need confirmation. Port 4001 remained closed.

## 2026-12-03 — Fresh fixture check passed and window opened

- The DBA reported TLS true, zero fixture collisions and the temporary login disabled. At 07:15 UTC, installed only the approved source-restricted public key and scoped SSH policy. The key expires at 07:45 UTC. SSH configuration and effective account settings passed validation before reload. The existing port 4000 PID was unchanged.
- Scheduled the private unit and temporary SSH access teardown at 07:45 UTC as a fallback. Opened the dedicated operator tunnel's masked key-passphrase window. The private registration service remained stopped while the operator tunnel and DBA activation were pending.
- The dedicated role's TLS connection probe returned SQLSTATE 28000. The local operator tunnel had no listener on port 4401 at the last check. Asked the operator to unlock the key and the DBA to activate the role in their existing TLS session. No registration requests, writes or RDS cleanup were performed.

## 2026-12-03 — Owner-verified private tunnel and unauthorized request

- The owner subsequently verified restricted SSH authentication and local port 4401 forwarding. Temporarily enabled the isolated registration flag, started the private backend on port 4001 and verified that unauthorized registration requests returned HTTP 401. The owner stopped the private backend, restored the flag to false and disabled the temporary RDS login. These are user-reported results. Authenticated registration, RDS readback and duplicate/validation tests remain pending.
- Independently confirmed the port 4000 backend is active with PID 12827, the private service is inactive, its opt-in is false and port 4001 is closed. The prior restricted SSH timer was armed for 07:45 UTC at the pre-deadline check. No completed connectivity or unauthorized HTTP tests were repeated.

## 2026-12-03 — Previous window closed and fresh window staged

- Verified that systemd's 07:45 UTC cleanup service deactivated successfully. The restricted SSH drop-in and enrolled key were absent, port 4001 was closed, the private opt-in remained false and the health backend was still active on PID 12827.
- Noninteractive `rio_admin` access had no approved saved credential, so used the owner's masked DBA terminal once. The read-only TLS-verified result showed zero synthetic fixture rows and a disabled temporary login. The terminal remains available for the next test and cleanup. No password or token was displayed or stored.
- Staged the source-restricted public key and service deadline for the proposed 08:00–08:30 UTC window. Both remain inactive pending confirmation. Authenticated persistence, duplicate and validation tests have not been run. No S3 or frontend changes were made.

## 2026-12-03 — Fresh window authorized and test coordination staged

- The user confirmed temporary authenticated registration testing and scoped cleanup for 08:00–08:30 UTC. Prepared the timed operator enrollment, restricted local tunnel, and tests for HTTP 201 persistence, normalized and concurrent duplicates, and required-field validation. The isolated service will set its registration flag to true only after tunnel and temporary RDS role activation.
- Staged a protected DBA driver for the owner's existing TLS-verified `rio_admin` session. It guards activation on the approved UTC window and restricted operator readiness, disables the temporary login before cleanup, and deletes only the two exact manifest rows after checking data and dependent references. No database password, token or private key was printed or copied.
- At 08:00 UTC, activated the source-restricted operator key and authenticated the dedicated Windows loopback tunnel on port 4401. The coordinator is waiting for the staged DBA driver in the authenticated session. The private service remains stopped and no registration requests have been sent.
- Verified the automatic private-service and scoped SSH teardown is armed for 08:30 UTC. The `operator-ready` marker is present. The `dba-activated` marker was absent at the latest check, and the port 4000 service was still on PID 12827. The private registration tests, RDS cleanup and follow-on S3/form plan remain pending.

## 2026-12-03 — DBA terminal reopened within the approved window

- At 08:06 UTC, verified the restricted loopback tunnel was still listening on port 4401. Reopened an owner-controlled EC2 terminal for a masked `rio_admin` login and the staged DBA driver. The launcher refuses to start the driver after 08:20 UTC or when an activation marker or existing driver is present. The existing tunnel and 08:30 UTC teardown remained in place.

## 2026-12-03 — Authenticated Sydney registration and teardown verified

- Reopened the DBA terminal with masked authentication and the approved driver. The temporary role connected to `rio_kolam` over verified TLS. The private service started on port 4001 with its opt-in true. Operator credentials were passed in memory and omitted from output and local files.
- Authenticated requests returned HTTP 422 for missing name and underage input, HTTP 201 for a valid fixture, HTTP 409 for its normalized duplicate, and one HTTP 201 plus one HTTP 409 for simultaneous requests for the second number. The isolated process then stopped and its opt-in was restored to false.
- The DBA matched exactly two rows by the returned IDs and fixture fields, checked for dependent submissions and deleted only those two rows. The final TLS-verified query showed zero fixture rows and the temporary role removed. The coordinator's final parser expected pipe-delimited output, but the reopened psql terminal produced aligned output. Independently verified the DBA success markers and the aligned result without rerunning any request or database change.
- Removed the temporary operator key and SSH drop-in, closed temporary access, cleared the private database password and token files, removed the run manifest, and stopped the fallback timer after verifying early teardown. Port 4001 is closed and port 4000 stayed on PID 12827. Wrote the plan for private S3 photo uploads and protected website form integration. No implementation, public enablement, frontend deployment or new AWS resources.

## 2026-12-03 — Private S3 photo backend implemented and checked locally

- Added an explicitly gated private upload route, a participant- and round-scoped operator grant, and JPEG/PNG content validation and re-encoding. Used the existing round, submission and image schema. The backend locks the participant and round during allocation, holds at most two slots, and rejects an exact normalized main-photo duplicate.
- Added the pinned private S3 adapter with IMDSv2 credentials, conditional writes and checksums. Both keys and photo metadata are committed in a recoverable reservation before upload. Only a complete pair is finalized. Expired reservations retain their manifests until both exact keys are deleted.
- Passed Prisma validation, backend typecheck, production build and all 21 backend tests with disposable PostgreSQL 17, mocked S3 and synthetic color tiles. `npm audit --omit=dev` found zero vulnerabilities. Preserved Linux and Windows optional packages in the lockfile. No landing page, normal registration route, health-only entry point or migration changes.
- Verified the existing EC2 IAM role via a read-only IMDSv2/STS probe. It lacks `s3:GetBucketVersioning`, and the role cannot read Block Public Access. The AWS owner must verify the bucket settings and approve the required bucket/prefix permissions. An approved development release, synthetic round, temporary database role and test window are also pending. No S3 objects, RDS rows, AWS policies, or frontend configuration were changed.

## 2026-12-03 — Sydney photo cloud preparation and release staging

- Rechecked with the EC2 instance role through IMDSv2 and STS. Both `get-bucket-versioning` and `get-public-access-block` returned `AccessDenied`. Recorded the bucket-scoped `s3:GetBucketVersioning` policy and separate bucket-owner checks in [[15-Deployment-Plan]].
- Packaged 23 allowlisted backend source files, verified every extracted file, and copied the archive to private EC2 scratch space. Verified the SHA-256 on both hosts and modes 0700 for the staging directory and 0600 for the archive. The application sources and active release were unchanged.
- Ran `npm ci`, Prisma validation, typecheck, build and tests against the extracted candidate on EC2 and locally. EC2 passed 19 tests and skipped the disposable PostgreSQL case. Locally, using PostgreSQL 17 disposable test storage, all 21 passed. A carriage return broke the first EC2 listener probe after the build checks completed. The corrected read-only probe verified zero port 4001 listeners and the active port 4000 service on PID 12827. `git diff --check` passed.
- Prepared the synthetic round, read-only DBA collision query, role and column grant templates, conditional 09:00–09:30 UTC window, and object-first cleanup and acceptance sequence. Neither the temporary role nor the round was created or activated. No live photo upload, RDS write, cloud cleanup or website integration occurred. Updated [[14-Testing-Plan]], [[15-Deployment-Plan]], [[17-Project-Progress]], [[18-Decision-Log]], [[19-Known-Issues]] and [[20-Approval-Gates]] with the actual results and remaining checks.

## 2026-12-03 — Sydney IAM, DBA preflight and restricted operator access verified

- The owner added `rio-kolam-s3-versioning-check` and verified bucket public access blocks, disabled versioning, SSE-S3 and existing object permissions. Through the existing EC2 role, the expected-owner versioning read returned an absent status. A single generated PNG passed conditional PUT with bucket-default AES256, checksum and byte-for-byte HEAD/GET checks. Anonymous HEAD returned HTTP 403 while the object existed. Exact DELETE succeeded. Post-delete HEAD returned HTTP 403 and the owner can verify absence at `private-photo-tests/preflight/e75a2665-cc20-4e24-bfba-727b126c7d7d/probe.png`.
- The checksum-verified Linux build was staged in a separate root-owned release. Files initially inherited restrictive scratch modes. After correcting the staged release modes, the isolated service identity imported the built module without starting it and read the regional CA. The existing release pointer and port 4000 PID 12827 were unchanged.
- Opened the masked DBA terminal. Its read-only preflight and the owner confirmed the correct role and database, verified TLS, zero application rows, zero fixture or round collisions, and an absent photo role with login disabled. The original Windows PowerShell 5.1 launcher emitted a missing method error even though preflight succeeded. Replaced that call with Windows absolute-path validation and successfully checked the updated launcher in PowerShell 5.1 without closing the live DBA session.
- The owner approved 09:00–09:30 UTC and scoped DBA activation and cleanup. At the approved start, enrolled the dedicated source-restricted SSH key, generated and validated a token in protected EC2 storage, and scheduled EC2 credential and access closure. Verified successful restricted public-key authentication from the same authorized source, local port 4401 listening and the cutoff timer active. Staged seven synthetic PNGs and guarded SQL for role preparation, activation, readback, recovery, and exact cleanup. The photo service remained stopped pending the protected database password and DBA activation.
- The Windows computer-use helper failed to attach with a missing kernel-assets path. The authenticated terminal remained available for manual masked input. The unattended test runner ended at the 09:15 activation cutoff with no DBA activation marker, no password in the protected service file and no API test manifest. It made no API submissions. Immediately executed and verified early EC2 teardown. Removed the restricted key, SSH configuration and private photo systemd unit, closed Windows port 4401, cleared both credential files, and confirmed no port 4001 listener. The port 4000 service remained active on PID 12827. The final DBA role state requires another read-only check through the authenticated session.

## 2026-12-03 — Fresh Sydney photo window and protected credential prepared

- The old SSH process originally used to locate the authorized identity had exited. Selected the still-open, previously verified owner connection associated with the DBA terminal and launched a fresh masked DBA preflight. TLS, database and role verified. All application counts, fixture collisions and round collisions were zero and the temporary role was absent.
- After the owner supplied the existing DBA password only in the masked EC2 terminal, the controller generated a cryptographically random temporary photo password, set it through PostgreSQL's native `\password` command and wrote the same value directly to root-owned mode-0600 service credential storage. The role's scoped grants were checked and it remained `NOLOGIN` and expired during preparation.
- The owner approved 10:10–10:40 UTC for restricted access, temporary activation, synthetic photo testing and scoped teardown. Reissued the dated isolated systemd, SSH, DBA and client steps. Reused the verified release and S3 data permissions. The existing port 4000 identity and service were outside the rollout.
- Within the approved window, the restricted SSH key authenticated from the confirmed source. Activated the temporary role and synthetic round, then started the isolated service on 127.0.0.1:4001. The operator token transferred into the client in memory. The client received HTTP 401 without authorization, two HTTP 201 synthetic registrations, HTTP 400 for a missing verification photo, HTTP 415 for forged PNG input, two HTTP 201 photo submissions, HTTP 200 with the original reference on retry and HTTP 409 for a third valid pair in the round.
- TLS-verified DBA readback matched both submitted rows, both weekly slots and four image metadata rows with the exact S3 keys and matching checksums, MIME types, sizes and SSE-S3. Seeded one real sample object with a paired RDS reservation and observed the sweeper remove the expired reservation and both manifests. A previously successful HEAD changed to HTTP 403 after recovery. Regular teardown accepted DELETE for all four finalized keys. The bucket owner can independently check the now-clean prefix `private-photo-tests/6a240d77-418f-42ea-a161-69cb4ee08011/`, since the EC2 role lacks listing rights and got HTTP 403 after object deletion.
- Stopped the private service, disabled the role and removed its scoped grants, deleted only the synthetic rows and retired the role. The final TLS query returned zero rows in all four application tables, zero fixture and round collisions and no temporary role. Removed the private unit and SSH configuration, cleared both credentials, stopped the teardown timer and confirmed Windows port 4401 and EC2 port 4001 were closed. The port 4000 backend stayed on PID 12827 and health and readiness passed. No new permission grants to the public service, application source changes or website rollout. Cloud acceptance remains awaiting review.

## 2026-12-03 — Controlled local website integration

- Authorized task: Controlled local website integration implementation and local testing only.
- Changes and file paths: Added `backend/src/private-website-adapter.ts` and `backend/test/private-website-adapter.test.mjs`; updated `frontend/app/registration.tsx`, `frontend/app/globals.css`, `frontend/.env.example`, and `backend/.env.example`. Preserved all existing uncommitted backend changes, `next.config.ts` (`output: "export"`), `backend/src/server.ts` (port 4000), and landing page design.
- Design: The loopback adapter (`127.0.0.1`, default port `4300`, excluding `4000`, `4001`, and `4401`) serves the Next.js static export and exposes same-origin `/api/private-test/{status,registrations,submissions}` routes enforcing `Origin` and `Sec-Fetch-Site` checks while holding the operator bearer token and upload grants exclusively server-side. The existing form (`frontend/app/registration.tsx`) activates private test mode only when built with `NEXT_PUBLIC_ENABLE_PRIVATE_TEST_FORM=true`, served over loopback HTTP, and confirmed via `/api/private-test/status`; it saves the returned `Participant ID` before uploading photos, locks re-registration during photo retry, preserves the `Idempotency-Key` across transient failures, rotates the key on photo replacement, and displays both `Participant ID` and `Submission ID` on completion.
- Commands and actual test/build results:
  - Backend `npm.cmd run prisma:validate`, `npm.cmd run typecheck`, `npm.cmd run build`, and `npm.cmd test` (with `RIO_PRIVATE_TEST_PG_BIN=C:\Program Files\PostgreSQL\17\bin`): 24 passed, 0 failed, 0 skipped (including disposable PostgreSQL 17 integration test).
  - Frontend `npm.cmd run lint -- --max-warnings 0`, `npm.cmd run typecheck`, private test `next build`, and rebuilt default public `next build`: all passed.
  - Playwright Chromium E2E tests against the live adapter and private backend passed at `1440x900` and `390x844` (client validation, `503` partial upload failure + safe retry with identical `Idempotency-Key` and zero duplicate registration, `422 PHOTO_INVALID` + photo replacement retry, `409` duplicate registration, focused confirmation with both IDs, zero leaked tokens, zero overflow), plus Chromium verification that the rebuilt public static export keeps submissions disabled with zero API calls.
- Issues and blockers: Cloud demonstration (SSH tunnel to EC2 port 4001, temporary RDS/S3 activation, pgAdmin/S3 console demonstration) and public deployment remain pending separate approval.
- Delivery status: Implemented — Awaiting Review.
- Next action: Await user review and explicit authorization before starting any private cloud demonstration or committing/pushing changes.

## 2026-12-03 — Private cloud demonstration preparation
- Authorized task: Record user acceptance of controlled local website integration and prepare (without activating) the private end-to-end AWS cloud demonstration.
- Local preparation: Built `frontend/out` with `NEXT_PUBLIC_ENABLE_PRIVATE_TEST_FORM=true`; verified `C:\Users\admin\.ssh\rio-kolam-operator.pub` matches the EC2 operator key; generated synthetic sample photos (`kolam-sample.png`, `verification-sample.jpg`) and DBA SQL templates (`dba_preflight.sql`, `dba_verify_demo.sql`) in scratch storage.
- EC2 inactive staging: Confirmed `rio-kolam-backend.service` active on `127.0.0.1:4000` (PID 12827), port `4001` closed, and client source IP `103.82.187.22`. Generated a fresh canonical 32-byte base64url operator token in root-owned mode-0600 `/etc/rio-kolam/private-registration/operator-token` without printing it. Staged inactive `photo-window.env`, `photo-operator.keys` (`from="103.82.187.22"`, expiry `2026-12-03T12:15:00Z`), and `rio-kolam-private-photo.service` (`RuntimeMaxSec=60min`, startup gate `11:15–12:00 UTC`) inside `/etc/rio-kolam/private-registration/`. Verified `/etc/ssh/sshd_config.d/90-rio-kolam-photo.conf`, `/etc/ssh/rio-kolam-photo-operator.keys`, and `/etc/systemd/system/rio-kolam-private-photo.service` remain absent and `db-password` remains empty.
- Delivery status: Preparation complete — Pending Approval for cloud activation.
- Next action: Request explicit user approval for the proposed `2026-12-03 11:15–12:15 UTC` (`16:45–17:45 IST`) window, masked DBA preflight/role/round setup, restricted SSH tunnel, isolated EC2 port 4001 startup, local adapter launch on `http://127.0.0.1:4300/`, and subsequent scoped teardown.

## 2026-12-03 — Approved window activation and protected demo mode plan
- Authorized task: Activate the `11:15–12:15 UTC` window, diagnose and fix the `psql` PTY prompt mismatch (`rio_kolam=>` on RDS `rds_superuser`), verify the active EC2 port `4001` and local `4300`/`4401` listeners, and prepare an implementation plan for a protected flexible-fictional demo mode before touching the active cloud service.
- Execution outcomes: Masked DBA setup succeeded (`DBA_SETUP_SUCCESS`: temporary role `rio_private_photo_test`, column grants, and `OPEN` round `91001` created). EC2 `rio-kolam-private-photo.service` active on `127.0.0.1:4001`, restricted SSH tunnel active on `127.0.0.1:4401`, local adapter active on `127.0.0.1:4300` (`{"enabled":true}`), and `rio-kolam-backend.service` unchanged on `127.0.0.1:4000` (PID `12827`).
- Plan prepared (no code modified yet): Proposed `RIO_PRIVATE_DEMO_FLEXIBLE_SYNTHETIC=true` opt-in in `backend/src/private-registration-server.ts` preserving strict fixture mode by default, accepting flexible valid fictional participant details under reserved fictional phone ranges (`+12025550100–0199` / optional Indian demo block), retaining all validation, bearer auth, upload grants, duplicate checks, 2-per-week limits, deadline expiry, and scoped `(round + window + phone-pattern)` cleanup.
- Delivery status: Implementation plan Pending Approval.
- Next action: Present the implementation plan to the user, confirm whether to close/reopen or extend cleanup for the current `11:15–12:15 UTC` window, and await explicit approval before modifying code or the isolated EC2 release.

## 2026-12-03 — Prior window closed, flexible demo mode implemented & tested, fresh window staged
- Authorized task: Close the `11:15–12:15 UTC` window, fix `dba-cleanup.py` verification parsing, implement and locally test the protected flexible demo mode (`+12025550100–+12025550199`), and stage a fresh cloud demonstration window for approval without modifying port 4000 or public submissions.
- Window closure & cleanup fix: Stopped local adapter (`127.0.0.1:4300`), local tunnel (`127.0.0.1:4401`), EC2 `rio-kolam-private-photo.service`, and `rio-demo-window-close.timer`; removed temporary SSH/systemd/credential files on EC2. Prior `dba-cleanup.py` run reported `FOUND: rounds=1, participants=0, submissions=0, images=0` and ran `DELETE` on round `91001` and `DROP ROLE rio_private_photo_test` before failing only on `splitlines()[-1]` matching `ROLLBACK`; fixed `dba-cleanup.py` to filter `|`-delimited rows and verified syntax (`py_compile`).
- Code changes: Added `RIO_PRIVATE_DEMO_FLEXIBLE_SYNTHETIC=true` opt-in in `backend/src/private-registration-server.ts` (strict mode unchanged by default), clarified `SYNTHETIC_FIXTURE_REQUIRED` message in `backend/src/private-website-adapter.ts`, documented flag in `backend/.env.example`, and added tests in `backend/test/private-registration.test.mjs` and `backend/test/private-website-adapter.test.mjs`.
- Local verification: Backend `prisma:validate`, `typecheck`, `build`, and `npm.cmd test` (with `RIO_PRIVATE_TEST_PG_BIN` PostgreSQL 17) passed **26/26** (0 failed, 0 skipped). Chromium Playwright E2E passed with flexible fictional participant details (`Ananya Krishnan Demo`, `+12025550155`, custom relation/age/email/locality/address).
- EC2 inactive staging: Packaged and SHA-256-verified `demo-flexible-20261203` (`5f23d357886f201fa2314680eb6b1876d6dd3a26e32a6933f659ea21493bad33`), verified `node --check` as `rio-kolam-private`, generated fresh operator token in `/etc/rio-kolam/private-registration/operator-token`, and staged inactive files for proposed **`2026-12-03 11:55–12:55 UTC`** (`17:25–18:25 IST`). Port `4000` stays active on PID `12827`, port `4001` is closed, and `db-password` is empty.
- Delivery status: Implemented — Awaiting Review; fresh cloud window Pending Approval.
- Next action: Request user approval to activate the `2026-12-03 11:55–12:55 UTC` (`17:25–18:25 IST`) supervisor demonstration window.

## 2026-12-03 — Flexible website cloud demonstration completed, cleaned up, and committed
- Authorized task: Execute the `2026-12-03 11:55–12:55 UTC` (`17:25–18:25 IST`) manual cloud demonstration, verify submission/image metadata and exact-ID cleanup, remove temporary access and credentials, restore the default public static export, update documentation, run security/secrets review, and commit/push to `rio` `development`.
- Cloud demonstration & verification: User submitted flexible fictional participant details (`+12025550100–+12025550199`) and two photographs through `http://127.0.0.1:4300/#registration` over the `127.0.0.1:4401 -> 127.0.0.1:4001` tunnel to `demo-flexible-20261203`, verified participant/submission/image rows in pgAdmin and both objects in the AWS S3 console, and ran `dba-cleanup.py` confirming `DBA_CLEANUP_SUCCESS` (`0` participants, `0` rounds, `0` submissions, `0` images, temporary role removed). Fixed the `Type=simple` port `4001` startup race in `launch_dba_and_tunnel.ps1` with a `10s` polling check.
- Post-demo teardown & baseline checks: Closed local adapter (`127.0.0.1:4300`) and SSH tunnel (`127.0.0.1:4401`), ran `photo-window-close.sh`, stopped `rio-demo-window-close.timer`, removed temporary SSH config/keys and systemd unit, verified `db-password` and `operator-token` empty and port `4001` closed. Confirmed port `4000` (`rio-kolam-backend.service`) stayed active on PID `12827` (`/api/health` and `/api/ready` HTTP `200`; `POST /api/registrations` HTTP `404`). Restored default public `frontend/out` (`npm.cmd run lint -- --max-warnings 0`, `typecheck`, `build`) and verified submissions disabled.
- Documentation & security audit: Documented the reusable supervisor demonstration procedure in [[15-Deployment-Plan]] and updated [[14-Testing-Plan]], [[17-Project-Progress]], [[18-Decision-Log]], [[20-Approval-Gates]], and [[21-Development-Log]]. Audited all modified and untracked repository files for credentials, tokens, private keys, real participant PII, build outputs, and whitespace (`git diff --check`), then committed and pushed to `rio/development`.
- Delivery status: Verified and pushed to `rio/development`.
- Next action: Public submissions, returning verification/OTP, admin panel, and Mumbai cutover remain gated on separate user approval.

## 2026-12-03 — Reusable supervisor demonstration window armed (`12:30–13:30 UTC`)
- Authorized task: Activate the reusable supervisor demonstration environment documented in [[15-Deployment-Plan]] without modifying code.
- Armed state: Generated fresh 32-byte canonical operator token in EC2 protected storage; armed restricted SSH (`from="103.82.187.22"`, `expiry-time="20261203133000Z"`), isolated systemd unit (`demo-flexible-20261203`), and `13:30 UTC` teardown timer (`rio-demo-window-close.timer`). Built `frontend/out` with `NEXT_PUBLIC_ENABLE_PRIVATE_TEST_FORM=true` and started local website adapter on `127.0.0.1:4300` (`{"enabled":true}`). Port `4000` stays unchanged on PID `12827`.
- Next action: User runs masked DBA setup + SSH tunnel launcher, performs supervisor demonstration (`http://127.0.0.1:4300/#registration`, pgAdmin, AWS S3 console), and triggers post-demo cleanup + public build restoration before `13:30 UTC`.

## 2026-12-04 — Permanent demo scripts and stale local cleanup
- Authorized task: Clean up stale local processes from the expired `2026-12-03 12:30–13:30 UTC` window, create and validate permanent `scripts/start-demo.ps1` and `scripts/stop-demo.ps1` scripts, and restore the public static build without changing application code or port `4000`.
- Local cleanup & build: Stopped stale local adapter (`node.exe`, PID `28808`) and parent PowerShell (`29352`), verified `Port4300=False` and `Port4401=False`, and rebuilt default public `frontend/out` (`Submission is disabled` verified).
- Scripts created & validated: Added `scripts/start-demo.ps1` and `scripts/stop-demo.ps1`; PowerShell AST validation (`Parser]::ParseFile`) passed for both.
- Blocker encountered: `ssh` to EC2 port `22` timed out because the workstation's public IP changed (`113.192.5.53`). EC2 port `4000` verification, EC2 `12:30–13:30 UTC` cleanup check, RDS `dba-cleanup.py`, and fresh window activation could not run remotely until the EC2 Security Group `SSH (22) -> My IP` rule is refreshed.
- Delivery status: Blocked on EC2 Security Group `My IP` refresh.
- Next action: User refreshes EC2 Security Group `SSH (22) -> My IP` (`113.192.5.53/32`) in AWS Console, then runs `.\scripts\stop-demo.ps1` followed by `.\scripts\start-demo.ps1` in VS Code terminal.

## 2026-12-04 — Idempotent EC2 cleanup fix and live verification
- Authorized task: Fix `scripts/stop-demo.ps1` / `photo-window-close.sh` handling when `rio-kolam-private-photo.service` is already unloaded, separate SSH connection failures (`255`) from remote command errors, verify port `4000` baseline, and verify `scripts/start-demo.ps1` readiness.
- Changes: Updated `/etc/rio-kolam/private-registration/photo-window-close.sh` on EC2 to guard `systemctl stop`/`reset-failed` when the temporary unit is absent and assert `rio-kolam-backend.service` active; updated `scripts/stop-demo.ps1` and `scripts/start-demo.ps1` to distinguish SSH exit `255` from remote errors and resolve `node.exe` explicitly.
- Verification: `Parser]::ParseFile` passed for both scripts; live execution of `.\scripts\stop-demo.ps1 -SkipRdsCleanup -SkipPublicBuild` exited `0`, confirming ports `4300`/`4401`/`4001` closed, temporary SSH/unit/credentials absent/empty, and port `4000` (`rio-kolam-backend.service`, PID `12827`) returning HTTP `200` for `/api/health` and `/api/ready` and `404` for registration.
- Delivery status: Ready for user's masked RDS cleanup (`.\scripts\stop-demo.ps1`) and supervisor demo launch (`.\scripts\start-demo.ps1`).
- Next action: User runs `.\scripts\stop-demo.ps1` (if any RDS/S3 demo data remains from the expired window) and `.\scripts\start-demo.ps1` in VS Code terminal.

## 2026-12-04 — Phase 05 standalone admin UI preview

- User approved the attached frontend-only brief. Created `feature/admin-panel` from `development`, preserving the four existing modified vault files and untracked supervisor demo scripts. Kept the admin app separate on loopback port 3001. No public frontend, backend, Prisma or demonstration script edits.
- Added the Next App Router workspace, reusable UI and preview state, and a typed fixture set for 24 fictional participants and 38 submissions. Implemented all nine screens, including the local login, dashboard, participants, gallery and review, rankings, winner selection and announcement, rounds and settings. Reused the original logo and locally licensed sample photos with credits. The design uses navy actions, subtle pink accents and the existing local Montserrat and Mulish fonts. The CSS chart required no chart dependency.
- Ran `npm.cmd install --no-audit --no-fund`, `npm.cmd run lint -- --max-warnings 0`, `npm.cmd run typecheck`, and `npm.cmd run build`. Playwright exercised the navigation and local workflows in [[14-Testing-Plan]] and passed all 36 route-width checks. Corrected table overflow caused by visually hidden text extending past the scroll region and verified the fix. The credential-pattern scan and `git diff --check` passed. No commit or push.
- Delivery is Implemented — Awaiting Review. Preview sign-in is local and mock edits reset on full reload or logout. Final competition dates and judging policy, the existing admin module from Ayyappan, authentication and live integration require separate review and approval.

## 2026-12-04 — Admin local integration Stages A–D

- Stage A: Kept the admin shell and separate port 3001 application. Replaced preview login with a single protected account using scrypt, an opaque 30-minute server-held session, expiry, logout and rate limits. Credentials stay server-side, and the owner-only bootstrap writes a verifier and refuses overwrites. Browser validation surfaced a pre-hydration form submission risk, which was corrected with a POST-only fallback and a hydration-gated submit control.
- Stage B: Added the isolated admin Express entry on 4002, parameterized Prisma reads, a dedicated read-only role and completed-only queries. Validated searches, pagination, role access and denial of writes against disposable PostgreSQL. No schema or migration changes. Compared the baseline entry, registration and private upload code with Git and verified the baseline router does not expose admin routes.
- Stage C: Connected the existing dashboard, participant lists and details, gallery, entries and rounds to typed API responses with loading, errors, empty states and refresh. Removed mock data from integrated views. Kept review, rankings and winners visibly pending. Next forwards only the admin route allowlist to loopback 4002 or approved tunnel port 4402.
- Stage D: Verified owner-pinned 60-second signed GET URLs for exact completed submission image keys and automatic renewal on an image-load failure. The production-build browser run used two registrations and four photos from the existing website adapter backed by disposable PostgreSQL and the local upload storage substitute. Both image kinds, response correlation and signed-link retry passed without production credentials. The isolated test API, disposable database and fixture files were cleaned up.
- Checks: Prisma validation, backend and admin type checks and production builds, admin ESLint, all 30 backend tests with PostgreSQL 17, Playwright on four widths, production dependency audits, account bootstrap, and Git whitespace and scope checks passed. The pinned pg/Prisma adapter emitted a nonfailing node-postgres concurrency deprecation warning on the admin detail read path.
- Stage E: Prepared the isolated Sydney setup, least-privilege grant template, protected account workflow, separate SSH tunnel, exact demonstration acceptance and scoped teardown in [[15-Deployment-Plan]]. The AWS stage is pending approval. No deploy, AWS or RDS changes, public registration changes, scoring, winner publication, commit or push.

## 2026-12-04 — Stage E isolated release and preflight

- Verified active port 4000 PID 12827, healthy readiness and inactive 4001/4002 before staging. Archived 31 explicitly selected backend source, lockfile and test files, verified the archive on EC2, built in private scratch space and installed a separate root-owned release. EC2 Prisma validation and build passed, with 26 tests passed and two database integration groups skipped. The service identity imported the admin entry and read the regional CA. Validated the inactive unit and companion command syntax.
- TLS-verified DBA preflight found one previous participant, round and submission, two image manifests, the older photo role and no admin reader. The user approved exact cleanup of the verified older run only. The initial cutoff check stopped before any deletes. The retained December 4 round dates and EC2 service journal then matched the older fictional row's timestamps. Staged an exact guarded two-key and database-ID cleanup and reopened masked DBA authentication.
- Reused the existing registration scripts without edits. Stage E registration and admin access use separate SSH aliases and destinations. The admin cutoff stops the isolated service and revokes admin credentials while retaining competition data. The fresh window starts only after preparation and operator readiness. The user's inspection confirmation is required before any new Stage E record is deleted.

- The independently approved prior cleanup verified the older fictional participant, two photo manifests and the retained December 4 demonstration timestamps. S3 accepted both exact-key deletions. The transactional DBA cleanup removed only those rows and the older role, then returned zero counts and no temporary roles. A fresh admin reader was created with only the tested SELECT grants, with login disabled and an expired deadline until activation. The user created the separate web account through masked entry.
- Started the fresh 06:32:07–07:32:07 UTC registration window and armed an independent admin timer for the same cutoff. Confirmed the new admin reader authenticated to AWS RDS over verified TLS in a read-only transaction. The first isolated admin start rejected systemd's mode-0440 credential copy. Kept the original application file check and configured systemd to copy the verifier into an unprivileged mode-0700 runtime directory as a mode-0600 file. The same verified release then served 127.0.0.1:4002. Both direct and proxied anonymous participant and image requests returned HTTP 401. Port 4000 stayed on PID 12827.
- Handed the manual test to the user on the two private URLs. No new Stage E record has been authorized for deletion. The cutoffs revoke access only. Await the user's explicit inspection confirmation and exact submission evidence before the separate new-run cleanup.


## 2026-12-04 — Private registration and admin members workflow

Recovered the existing `feature/admin-panel` implementation and preserved valid changes. The user's updated brief approves three configurable weeks in Asia/Kolkata, ages 18–60 inclusive, and public launch date December 16. Implemented fictional mobile lookup, returning code verification, completed-entry counts and a round-bound upload grant. The registration form reports a confirmed upload receipt and remaining chances. The admin lists actual participant records and shows completed and available weekly counts. The gallery starts at the active week. No Prisma schema or migration was changed.

Added an opt-in separate static export and a local start/stop PowerShell launcher that records only process identities, keeps the existing time-limited scripts compatible and performs no data cleanup. The new manual backend opt-in is isolated from the time-bounded profile. All existing admin and photo authorization expirations remain in place. Updated requirements, security, deployment, tests, progress, known issues and the two implementation phases.

Verified read-only through existing SSH that only `127.0.0.1:4000` is listening on EC2 and that its PID is 12827. The old admin reset was not verified after its approved window expired. The EC2 role did not have the bucket-level Public Access Block read permission. Existing successful private S3 workflow and console access verification remain historical evidence. No AWS, RDS, S3, public deployment, commit or push action was taken. There is no approved supervisor HTTPS path. See [[14-Testing-Plan]] for current checks and [[15-Deployment-Plan]] for exact setup and masked admin instructions.


The final browser run confirmed the registration, returning, limit, real local member and matched photo flows. An Asia/Kolkata result-handling offset was corrected by pinning both isolated database sessions to UTC. The complete backend suite passed all 31 tests without skips, and both app checks, including the independent private export, passed. The temporary browser listeners and stale earlier local admin process were stopped. The first disposable browser fixture database process was stopped, but automatic removal of its directory was blocked by terminal policy. It is separate from the application database and contains only local synthetic fixtures. See [[19-Known-Issues]] for the path.


## 2026-12-04 — Live laptop demo restoration

Deployed the already-validated compiled private backend into the isolated root-owned release with SHA-256 `8f9183084b27e31cec5e9638c9fea159c15b3aee131e80eef62f2adbb0cf853b`. The archive matched on EC2. The new units use protected credentials, trusted RDS CA, dedicated service accounts, and no fixed runtime timer. The owner set the temporary admin verifier through a masked terminal. The expired Stage E access and current replacement credential were kept separate. Existing synthetic RDS records and S3 objects were preserved.

Fixed the operational laptop launcher to select one Node executable and reuse the already authenticated restricted tunnel without prompting again during process launch. The first launch failed because PowerShell resolved multiple Node executables. The corrected launch started both local apps and retained the restricted SSH session. No application functionality changed.

Live registration verification passed, including 2→1→0 chances and third-entry HTTP 409. A separate TLS and IAM check verified two completed RDS entries associated with one unique participant and four corresponding encrypted S3 objects. No schema migration, external ingress, existing record cleanup, commit, or push. See [[14-Testing-Plan]] for the verification detail.


The restored port 4000 baseline returned health and readiness HTTP 200 and registration HTTP 404. Both private services and laptop URLs remained available after verification. The browser admin session remained unauthenticated through the verification wait. A successful authenticated on-screen admin check was not recorded. The existing test entries and S3 objects were kept for the operator's demonstration.


## 2026-12-04 — Private registration correction

Updated `frontend/app/registration.tsx`, the private registration server, the photo lookup route, the website adapter, shared backend normalization and scoped demo configuration. Preserved operator authentication, returning-code binding, active round selection, consent and eligibility, duplicate detection, weekly slots and the two-photo requirement. Added Indian normalization and returning-flow checks to the existing disposable database regression, plus gated configuration tests.

Built the isolated export into `frontend/out-private` and confirmed the default static export index hash remained unchanged. Uploaded the checksummed registration release and restarted only the Sydney photo unit and the Windows adapter. Verified EC2 admin PID 44899 and baseline PID 12827 remained unchanged, and the local admin and SSH process identities also remained unchanged. No RDS records, privileges, schema, S3 objects, landing publication, admin code, commit or push were changed by this correction.


## 2026-12-04 — Repair the disabled registration button

Updated `frontend/app/registration.tsx`. The old disabled condition required `workflowComplete`, computed from a separate React draft and photo conditions even after mobile and weekly lookup succeeded. Playwright reproduced a silent block with a browser-native field value missing from that draft and with an invalid optional email. The form now reads current profile values and consent from the browser on input and blur and reads them again on submit. Visible validation messages identify what still blocks submission. No backend, RDS, S3, admin or SSH configuration changed.

Frontend lint, TypeScript, isolated production build, both browser checks and `git diff --check` passed. The default public export stayed unchanged. Restarted only the localhost registration adapter on port 4300. The admin and tunnel process IDs were unchanged. EC2 confirmed the registration API PID 46215, admin PID 44899 and baseline PID 12827 remained active. Nothing was committed or pushed.


## 2026-12-05 — Keep Submit Entry clickable

Removed the validity and eligibility gates from the button's disabled condition in `frontend/app/registration.tsx`. The click handler reads the actual form, validates profile, mobile, age, returning authorization, consent and both photos, and associates feedback with each invalid control. It reports closed rounds or exhausted weekly chances before submitting. The in-flight guard prevents duplicate requests. Backend rules, tokens, database, object storage and admin code were unchanged. Rebuilt the private frontend, restarted only the localhost website adapter and verified the page using controlled API responses. The local SSH tunnel and admin process IDs stayed unchanged. No commit or push.


## 2026-12-05 — Prepare permanent admin deployment

Added the Vercel server-only HTTPS upstream configuration, exact-origin checks, backend gateway bearer guard, permanent read-only Sydney role profile, dedicated STS image-read role and a systemd boot/recovery template. Preserved existing registration limits, returning proof, public-disabled paths and demo startup. See [[15-Deployment-Plan]] for exact project settings, protected credential setup, remaining approvals and cutover prerequisites.

Prisma, backend type checks and build, 32 backend tests, two admin upstream tests, frontend and admin lint, type checks and builds passed. The browser checks passed on the running private registration adapter with controlled responses and against disposable PostgreSQL/admin fixture data. The gateway fixture returned 401 for an anonymous HTTPS request. The EC2 inspection was read-only and confirmed the temporary admin unit is active on loopback and has no approved HTTPS gateway. No Vercel deployment or AWS activation was performed. The approved Git branches are `feature/admin-panel` and `development` on `rio` and the fetched development base was `fee08e3f12c6a870a0d408de9faff9627d304f4e`.


## 2026-12-05 — GitHub delivery

The tested implementation commit is 2ce638d636ce0ab989396720161e33757d152a4f. Both GitHub branches, feature/admin-panel and development, were verified at this commit before the documentation-only delivery record. Development advanced by fast-forward. Production gateway configuration and the manual Vercel deployment are pending.

## 2026-12-05 — Always-available client demo preparation

- Staged the operator-chosen admin verifier through a masked EC2 prompt. A read-only SSH check confirmed root:root mode 0600. The existing Stage E unit and login remain in place.
- Added the opt-in hosted registration route and tester gate under `frontend`, the isolated hosted adapter and configurable RDS/S3 development targets in `backend`, and the configurable signed-image origin in `admin`. Added the two dedicated systemd unit templates. No migration changed.
- Backend Prisma validation, generation, typecheck and build passed. All 34 backend checks passed, including disposable PostgreSQL 17, TLS, authorized-origin upload and exact-deadline rejection. Admin lint, typecheck, build and both upstream tests passed. Frontend lint, typecheck, default static build and Vercel-profile build passed. A local hosted smoke test observed 401 without tester access, 200 with access, 404 on a wrong host, 401 without access to status and 404 for an attempted multipart request through Vercel.
- The gateway, external DNS/TLS, new database and IAM grants, service cutover, Vercel deployments and live hosted registration/admin verification remain pending. Recorded provider settings and the approval sequence in [[15-Deployment-Plan]]. No demo records were deleted.

## 2026-12-05 — Standalone admin demo delivery

- Added an explicit standalone profile to the existing admin routes and layout, preserving the local and hosted AWS upstreams. Nine fictional participant profiles, 13 linked submissions, three demonstration rounds and the existing credited Kolam images exercise the current screens. No registration, AWS or database changes.
- Added masked password verifier provisioning, exact-origin sign-in and logout, per-instance throttling and cross-instance validation of 30-minute signed cookies. Configuration examples contain placeholders only. The selected password, verifier and session key were not used in local tests or committed.
- Admin lint, Next.js production build, typecheck and all three Node tests passed. The production-server test covered locked routes, invalid credentials, oversize input, wrong Origin, signing and expiry, rate limits, pagination, linked history, two local photo endpoints and logout. Chromium exercised login, dashboard, participant search, participant detail and history, gallery entry and logout against the local production build. The in-process hosting test also verified both image responses. No deployment was performed.
- Build settings and the masked PowerShell workflow are in [[15-Deployment-Plan]]. The implementation is ready for user review and manual Vercel deployment.

## 2026-12-05 — Standalone fixture correction

- Updated `admin/lib/demo-data.ts` with November 18–26 registrations, November 28 and December 5 submissions, and masked +91 demo contact values. Kept the existing sample names, fictional-data banner and December 16 competition start in IST. The UI, authentication and AWS mode were outside the change.
- Extended `admin/test/standalone.test.mjs` to check every participant and submission date, registration-before-submission order, visible phone masking, masked-number search and the unchanged first round opening. Admin lint, production build, TypeScript and all three Node tests passed.

## 2026-12-05 — Approved IP-only gateway preparation

- Confirmed the existing EC2 public IP and the running loopback-only port 4000, 4001 and 4002 services. The web security group is `rio-backend-sg`. The instance role was denied `ec2:DescribeSecurityGroups`. Requested authorized console action and both exact Vercel origins.
- Installed free Nginx and Certbot 5.10.0. Verified `nginx -t`, local challenge-file delivery, HTTP 404 on other paths, active automatic renewal timer and reload hook. Created separate root-owned mode-0600 gateway tokens without displaying values. The port 4000 health probe still returned ok.
- Pinned the approved IP in the admin, registration and adapter gateway settings. Existing HTTPS DNS origins remain supported. Added regression checks for IP canonicalization and rejection of unexpected or private IPs. The inactive HTTPS template passed Nginx syntax testing with a disposable certificate. No application route was exposed.
- Backend Prisma validation, typecheck, build and all 34 tests passed. Admin lint, typecheck, build and three tests passed. Frontend lint, public static and hosted builds, typecheck and the IP validation test passed.
- At the last check, external TCP 80 timed out, so no trusted certificate was issued and HTTPS was not enabled. The existing laptop demo remained active. Hosted admin S3-role assumption was unavailable. Both cloud application flows and manual Vercel updates remain pending. No AWS plan, IP allocation, paid resource, IAM grant, database grant or Vercel deployment changed.

## 2026-12-05 — Phase 1 registration ID correction

- Added an owned sequence, deterministic backfill, format constraint and private legacy reference while retaining the existing primary key, foreign keys and photo keys. The original migration was unchanged. Existing returning codes still require the original phone and proof.
- Updated registration confirmation, existing admin views and search, and fictional admin fixture IDs. Recorded the future requirements for multiple judges, separate permissions, individual scores, average scores and highest-scoring entry selection. No judge, ranking, winner or AI implementation.
- Passed Prisma validation, migration deploy and status on disposable PostgreSQL 17, with no schema difference. Passed backend typecheck/build and 35 tests, including concurrent RIO999/RIO1000, legacy code authorization and linked submission/photo retention. Passed admin and frontend lint, type checks and builds, all three admin tests and one frontend test.
- No live or persistent development database was migrated, and no gateway or AWS settings changed. The first auxiliary Windows database probe was stopped after its launcher stalled. Automatic tool review blocked removal of its remaining temporary folder at `C:/Users/admin/AppData/Local/Temp/rio-id-migrate-check-HsBoeT`. The successful replacement probe cleaned up its own cluster.

## 2026-12-05 — Registration and independent judging workflow

- Reused existing registration and upload flows. Short entry references are derived from the participant, assigned round number and saved slot; retries, historical links and storage keys keep their existing identifiers. Updated registration, history, dashboard, gallery and search.
- Added a role-aware admin and judge workspace, individual scrypt accounts, explicit weekly rosters, a five-criterion rubric, score drafts, immutable finalization and append-only revisions. The admin gets individual score details and weekly summaries; a judge receives only the assigned rounds and their own review.
- Passed 36 backend tests, 3 admin tests and the frontend test. Backend Prisma validation, builds, type checks, both app lint checks, public/hosted registration builds and admin build passed. All migrations applied on disposable PostgreSQL 17 with current ledger status and no Prisma schema drift. Mobile Chromium verified the mock-backed Next judge form and restricted navigation. Chromium also inspected the official site's loaded fonts and computed styles at 1280 px and 390 px.
- Trusted HTTPS on the existing Sydney IP and Certbot renewal dry run passed. The IP SAN matched and app API routes returned 404 during preflight. Port 4000 remained healthy. Read-only TLS verification showed no sequential ID sequence or judge tables on RDS and no hosted reader/photo/judging roles. No live migration, judge creation, demo write, Vercel deployment or purchase was performed.


## 2026-12-07 -- Judge password visibility and ten-point scoring

- Added independent password visibility buttons to both fields in Create Judge and Reset Password. Retained validation, autocomplete and authentication. Controls start masked for each new form.
- Converted scores at the admin frontend API boundary and preserved the fixed integer database scale. Field limits are 2.5, 2.5, 2, 1.5 and 1.5. Historical 63 points display as 6.3/10. Inputs use tenths and the existing server validation and exact ranking comparison still operate on integer points.
- Admin lint, typecheck, production build and five tests passed. All 36 backend tests passed on disposable PostgreSQL. Playwright with a mocked local API verified independent toggles at 1280 and 390 px, historical score display, decimal validation and the exact unscaled API payload. No database rows, schema, AWS services, or deployments changed.


## 2026-12-07 -- Weighted scoring feasibility and ranking proposal

- Reviewed the judging SQL, Prisma models, server inputs and aggregation, and admin score conversion. Ran an exact integer-product check: 0.1 at 25% yields 0.025/10, and 0.1 at 15% yields 0.015/10. Neither fits the existing whole-number columns. Maximum marks resolve exactly to 10/10.
- Documented the required precision change, historical score and draft safeguards, exact comparison rules and the proposed tie policy. Scoring code, migrations, database contents and hosted services were not changed. Application regression and browser checks await the implementation.


## 2026-12-07 -- Exact weighted scoring and local migration

- Added the approved precision migration and applied it to loopback PostgreSQL with a masked local administrator prompt. Verified migration history, both numeric(5,2) columns and unchanged counts of 7 participants, 0 submissions, 0 scores and 0 revisions. Restarted the local admin API and frontend. Port 4000 remained ready.
- Added a versioned score payload with raw criterion tenths, server-side weights, null for missing draft marks, and full-precision aggregation before formatting. Historical totals and revisions remain intact. The existing finalized-review lock, role and roster checks, optimistic versioning and same-participant equal-entry handling remain enforced.
- Prisma validation, both type checks and production builds, admin lint, 36 backend tests and five admin tests passed. Disposable PostgreSQL tests exercised pre-migration finalized data, fractional totals, multiple judges, equal entries, missing marks, drafts and locks. Desktop and mobile browser checks verified weighted inputs, exact preview, draft and finalization behavior. Hosted systems and winner logic were not changed.


## 2026-12-07 -- Participant ordering and Rio Hospital administrator preparation

- Reordered the participant and recent submission tables and aligned the pending rankings header. Kept existing query and mobile scroll behavior. Playwright verified ID-first order and ID search at 1280 and 390 pixels on the active local panel.
- Added an optional protected candidate verifier with a display name, distinct email protection and both-role email checks. The existing account verifier remains in place. Opened local email and masked password prompts. Synthetic verification confirmed both administrator credentials and the candidate display name. Official credential entry and verification are tracked separately.
- Admin lint, admin and backend type checks and builds, Prisma validation, 37 backend tests including disposable PostgreSQL scoring and five admin tests passed. Port 4000 remained ready. No migration, push, or hosted change was performed.


## 2026-12-07 -- Weekly event features and deployment gate

- Implemented exact ranking, unique participant selection, explicit manual tie review, approval and immutable publication. Published results expose only approved snapshot registration IDs and places. Added on-site updates and pdf-lib downloads protected by the existing returning proof and database identity check.
- Verified ranking, provisional scores, approval order, concurrent publish retries, public output and private certificate authorization with synthetic data on disposable PostgreSQL. Preserved weighted scoring, judge form controls, existing registration and admin authentication. Checked the protected official candidate verifier without reading values into logs.
- Existing gateway and Vercel sign-in probes responded as expected. EC2 SSH timed out. No hosted migration, permissions change, Vercel settings change, or push was performed. Deployment requires the approved cutover checks above.


## 2026-12-07 — Final local release verification

- Implemented the provisional three-prize policy and exact criterion comparisons, including legacy scores. Fully unresolved ties still require recorded admin review. Ranking responses page at 40 rows and shortlist only eligible prize positions and cutoff ties. The 4,500-participant and 9,000-entry ranking regression passed. This is a ranking check, not a hosted load test.
- Reused the existing RIO logo in the on-demand demo PDF. Admin and identity-verified participant downloads share a stable issuance ID. Verified Tamil/Latin name rendering, certificate denial for unauthorized users and absent prizes, exact publication concurrency, and the existing registration, upload, judging and revision protections using disposable PostgreSQL and fictional data.
- Passed 39 backend, five admin and one frontend tests, Prisma validation, lint for both frontend applications, and backend, Admin and hosted-profile website production builds with TypeScript checks. Browser checks at 1280 and 390 px verified all three prize labels, congratulations and the certificate control against local fixtures.
- Checked the existing protected Rio Hospital candidate verifier metadata without printing secrets. No persistent database migration, hosted changes, production publication, registration activation or push was performed. The previous SSH timeout remains the hosted cutover blocker.

## 2026-12-11 — Client handover fixes and deployment preparation

The live sponsor gateway had a 16 KiB Admin body cap and the old sponsor editor/API capped inputs at 256 KiB, rejecting common images before a useful error. The previous sponsor route stored inline bytes. The candidate accepts actual JPEG/JFIF, PNG and WebP input up to 2 MiB, normalizes it and stores new logos in private S3. The existing metadata row stores a unique scoped object key. Sydney's candidate build and a synthetic S3 round trip passed. The Admin recovery list failed on a competition ownership column unavailable to its PostgreSQL role. The scoped grant and revised request/list flow supply ownership and contact metadata, keep public acknowledgements generic and avoid duplicate requests. Re-entering the flow no longer restores a private code. The original participant-specific quota was not verified from live evidence; the fixture confirms owned-scope counts and round isolation.

Added competition-scoped Admin browsing, compact Dashboard, week-wise participant counts, lifecycle protections and a read-only developer cleanup inventory. Backend regression run passed 48 tests, with the expanded competition scenario passing again after correcting its synthetic phone fixture. Prisma validation and production builds passed, including the hosted registration build, and browser checks passed at 1440, 768 and 390 px. The Sydney demo candidate was staged before the guarded cutover.

The deployed Sydney candidate passed the demo-only migration, TLS role checks and before/after fingerprints with the 17:17 IST recovery point. The authenticated gateway probe passed, port 4001 denied anonymous traffic and port 4000 retained PID 81646. A nested Nginx sponsor path initially returned 404; adding its explicit loopback upstream corrected it. The route accepts a 32 KiB request up to Admin authentication while the ordinary Admin cap still returns 413. The Admin and Registration unit suites passed 5 and 2 tests respectively. No official changes or test-data purge ran.

Both Vercel Production checks succeeded for the Sydney-compatible release. Hosted Registration, Admin and Judge passed the browser checks at 1440, 768 and 390 px. Registration readiness and the public result feed returned 200; anonymous competition and recovery APIs returned 401. The final frontend follow-up accepts formatted Indian mobile numbers, normalizes older UUID-based registration IDs, and shows validation errors before sending a recovery request. Its frontend lint, production build and two unit tests passed.

## 2026-12-12 — Official handover and verified demo inventory

Confirmed that the ended demo competition still stored ACTIVE and had one entry each in Weeks 1 and 2, an assigned active judge in all three weeks, and zero published shortlists. The previous completion guard also required publication for the empty third week. The revised API skips empty weeks and names pending publication, unfinished uploads or final results. The expired draft had no scheduled submission window remaining, so it now shows Edit, Sponsors & Prizes and Delete only. The competitions UI lists each competition separately with IST dates and grouped actions.

SSH, private RDS TLS and the baseline port 4000 check passed. The approved exact demo scopes contain 10 participants, 13 submissions, 26 photos, 5 sponsor logos, 10 legacy scores, 2 published shortlist versions and 3 recovery requests. The 31 private source keys were verified and copied to protected recovery objects. No cross-scope key reference was found. The official database remained separate with three retained rounds and zero participant, submission and photo rows at preflight. Local verification included a 49-test backend regression run, three Registration and five Admin tests, Prisma validation, TypeScript, lint, production builds, PostgreSQL lifecycle and exact-ID cleanup, and desktop/mobile browser checks for closed official registration and the competition action matrix.

Sydney official migration and scoped grants passed at the 10:07 IST recovery point. The first round comparison included new ownership columns, and the first activation inherited the demo round list. Comparing only the original round columns, clearing demo-only variables, and resetting the two affected systemd start counters allowed verified activation without rerunning the migration. The Judge verifier matched, original official round values matched and port 4000 retained PID 81646. The official readiness probe passed on port 4001 and through HTTPS, and the official public snapshot had no active competition.

## 2026-12-12 — Admin weekly records redesign

Replaced history text lists with five record views, real private photo thumbnails and scoped links back from the existing participant and submission details. Week filters derive from stored rounds, registered participants are counted only when they have entries in that week, and published result views use snapshots instead of rebuilding historical results. Added separate historical rankings and shortlists, latest final prize order, and the existing certificate authorization. Historical workflow writes are rejected.

Dashboard progress now shows submitted, reviewed and pending counts alongside the IST timeline. Rounds & Schedule uses compact sections, links to the existing authorized editor and opens the correct week's entries. The disposable PostgreSQL regression exercised 2-, 3- and 4-week publications, scoped counts, historical image routes, read-only enforcement and stored winner scores. The Sydney candidate built with the same dependency lockfile. Final browser checks passed on desktop, tablet and mobile. The confirmed 10:37 IST recovery point passed the guard, and Sydney verified the Admin-only cutover.

## 2026-12-12 — Public hero and closed registration form

Updated frontend/app/page.tsx and frontend/app/registration.tsx. Removed only the Tamil hero subtitle. Retained all form controls when closed and blocked registration, photo checks and uploads from the closed form. Lint, TypeScript, the official-profile production build and all three access regression tests passed.

Playwright verified desktop, tablet and mobile layouts. Closed first-time and returning submissions sent no POST requests with sample files selected. A simulated opening restored form validation through the existing schedule refresh without reloading.

## 2026-12-12 — Official contact and draft saves

The operator reported HTTP 401 on POST /api/admin/competitions. Authentication rejects missing, expired or invalidated sessions before the draft handler. Admin sessions are process-local, and a service restart was observed. The reported workflow HTTP 404 is expected with no active competition. The official role, round constraints and retained legacy rows passed a TLS-verified read-only preflight. The isolated official-role fixture verified 2-, 3- and 4-round create, edit, sponsor listing and manual activation with dynamic prize counts and hamper details. Browser retry after a simulated 401 retained exactly the same form payload. The existing 16 KiB gateway limit also rejected larger drafts with HTTP 413. A scoped gateway reload fixed that limit and passed auth, readiness and unchanged PID checks. Both frontend lint and TypeScript production builds, five Admin tests, three registration access tests, backend build and Prisma validation passed.

## 2026-12-12 — Sponsor, prize and contact presentation

Updated the public page, sponsor component, sponsor section, styles, content and public configuration types. Verified one, two and four sponsors in Playwright on desktop, tablet and mobile, including hover, click, tap, keyboard, optional links, reduced motion, configuration refresh, visible prizes and no overflow. Frontend lint, TypeScript, three access tests and the official profile production build passed. Live verification follows deployment.

## 2026-12-12 — Shortlist confirmation and Rankings

Read-only TLS review confirmed both saved Week 1 entries exactly matched the finalized scores and current recommendations. The limit was two, the participants were distinct, judging was complete, publication was open and the writer had SELECT and INSERT. The saved state was REVIEW, while the publish API required APPROVED and the UI never sent that step. The confirmation now writes both audited versions atomically. Isolated PostgreSQL regression passed two-, three- and four-week workflows, real Admin authentication for shortlist and final publication, duplicate retries, selection persistence, stale limits and score revisions, participant status, public results and final rankings.

The Admin production build, TypeScript, lint and five Admin tests passed. The backend build and Prisma validation passed. The general suite passed 40 tests with three PostgreSQL suites skipped in that run; the affected PostgreSQL ownership suite passed separately. Playwright verified the action spacing, confirmation dialog, duplicate-click prevention and stale-limit refresh at desktop, tablet and mobile widths.

## 2026-12-12 — Recovery and final UI corrections

Parent mobile input was not passed to the recovery component, whose validation read separate state. Some controls lacked the standard field wrapper. Dashboard recovery loaded only the selected competition. The Judges summary queried a legacy publication table unavailable to the official role. The replacement keeps scoped assignment and reassignment controls and uses the weekly scoring store. Isolated PostgreSQL with official role grants passed recovery through the real adapter, persistence, generic unknown and invalid responses, duplicate requests, active preference, historical ambiguity, password-confirmed reset, old-code rejection and certificate download. It also passed weekly and final publication and consented name projection. Admin and frontend lint, TypeScript builds, Prisma validation, five Admin and three site tests, and desktop/tablet/mobile browser fixtures passed.

## 2026-12-12 — Admin winner contacts and layout

Added winner cards with the published prize position, score, submission and week, plus scoped contact, certificate and details actions. Removed the empty assignment column after publication and preserved saved assignment states and review controls. Grouped schedule information and aligned Dashboard progress with the timeline. Added official-role coverage for contact privacy, historical association, correct certificate downloads and rejection of stale PDF links.

## 2026-12-12 - Public landing page registration and Tamil copy

Updated frontend/app/registration.tsx, returning-code-recovery.tsx, registration-copy.tsx, competition-rules.tsx, content.ts and globals.css. Added a self-hosted Noto Sans Tamil subset and its OFL. Verified with frontend lint, typecheck, official-profile production build, three demo-access tests and Chromium checks at 320, 360, 375, 390, 414, 768 and 1440 px. Browser fixtures covered form layout, Tamil font loading, rules link and Escape dismissal, unchecked optional consent, mandatory Instagram validation and the closed-window response. The tested validation paths sent no write requests. Implemented - Awaiting Review. Client review is requested for the Tamil consent and prize eligibility wording.

## 2026-12-12 - Bilingual public landing page refinement

Updated frontend/app/registration.tsx, registration-copy.tsx, participant-updates.tsx, competition-rules.tsx and globals.css. Frontend lint, TypeScript, all three access regression tests and the official-profile production build passed. Chromium screenshots at 320, 360, 375, 390, 414, 768, 1024 and 1440 px were reviewed. Isolated browser requests covered a long filename and preview, closed and invalid submission, a successful receipt, recovery loading, participant update and certificate actions, and rules dialog opening, keyboard dismissal, and scrolling. No production data was written.

## 2026-12-12 - Compact bilingual registration controls

Updated public registration, registration copy, recovery, participant updates, competition rules and styles. Frontend lint, TypeScript, three access regression tests and the official-profile production build passed. Chromium checks at 320, 390, 768, 1024 and 1440 px covered card sizing, picker and file-status alignment, filename wrapping, image preview and removal, closed-registration feedback, returning-code labels and all 14 rules. Screenshot review confirmed stacked mobile and tablet cards and aligned desktop cards.

## 2026-12-12 - Bilingual public judging criteria

Edited frontend/app/content.ts, page.tsx and globals.css for bilingual judging copy. Frontend lint, TypeScript, three access regression tests and the official-profile production build passed. Reviewed Chromium screenshots at 320, 390, 768, 1024 and 1440 px. Verified five bilingual cards and their weights, rules and consent translations, English-only routine controls, and responsive photo alignment with a long filename.

## 2026-12-12 - Compact public registration form

Changed frontend/app/registration.tsx, registration-copy.tsx and globals.css. Frontend lint, TypeScript, three access regression tests and the production build passed. Reviewed full registration screenshots at 320, 390, 768, 1024 and 1440 px. Compared initial form heights at 390, 768 and 1440 px against 66424c6: 2081 to 1804, 1805 to 1549 and 1339 to 1079 px. Isolated Chromium checks verified closed-registration feedback, returning fields, required flags, upload alignment, recovery validation and a mocked recovery response.

## 2026-12-14 - Client revision phase 1 public landing page

Updated public content, page, rules, registration copy, sponsor rendering and metadata in frontend/app and added approved artwork to frontend/public/images/sponsors. The Toyota PDF was rendered to WebP with all marks intact. Only surplus outer whitespace was trimmed from the Theni variants to improve legibility. Verified 8b9f43d on the remote deployment branch with a successful public Vercel status. Lint, TypeScript, three access regression tests and production build passed. Chromium checked 320, 390, 768, 1024 and 1440 px, sponsor fallback and configured precedence, a full four-group rotation and reduced motion, rules, schedule, four weights, metadata and mobile registration. No production writes were performed.

## 2026-12-14 - Phase 2 revised competition workflow

Added the revised-competition migration and restricted grants, transactional IST entry limits, final qualification and explicit result snapshots, coordinated Registration/Admin/Judge UI and route-specific upload limits. Ran Prisma validation, backend TypeScript and production build, Admin and Registration lint, TypeScript, production builds and their regression suites (5 and 3 tests). Backend: 51 passed on disposable PostgreSQL 17. The direct adapter accepted a 10,055,767-byte JPEG and a 10,278,393-byte PNG in one entry and rejected a photo over 10 MiB. Fixtures exercised midnight rollover, concurrent requests, failure cleanup, final-round access and scoring, approval and publication, winner-only certificates, historical scores and legacy flows. A restricted legacy recovery fixture also caught a redundant phone-column read by the judging role. Legacy recovery now reads the recipient through the existing Admin reader, with official identity checks preserved. Chromium at 390, 768 and 1440 px exercised revised criteria, upload limit guidance, responsive registration and final returning-participant access with mock public endpoints, and the legacy five-criteria/5 MB fallback. Staff Chromium checks at the same widths covered draft controls, dashboard counts, round 53 / entry 03 routing, final shortlist endpoints, and four-criterion weighted scoring and finalization through the Admin proxy. No production data or settings were changed.

## 2026-12-14 - Phase 3 final verification and coordinated release

Added the Admin schedule preset and backend/DB pending-policy activation guard. Corrected the public exclusive-midnight date display and enforced the 5 MiB hosted default in both upload services with matching error responses. Ran npm run prisma:validate, typecheck and build for backend and npm test with disposable PostgreSQL 17 (51 passed). Admin/site lint, type checks, production builds and regression tests (5 and 3 passed) completed. Production npm audit reported zero advisories in all three projects. Mocked Chromium at 390, 768 and 1440 px verified exact date ranges, Tamil title, sponsor fallback/grouping/override and mobile rotation, the 5 MB form, Admin preset and four-criterion Judge finalization. Isolated tests covered access and recovery, legacy scores, IST daily concurrency, shortlist and award publication, winner certificates, explicit opt-in 10 MiB support and rejection over 5 MiB under the hosted default, without live test writes. Registration, Admin and Judge URLs and public status returned HTTP 200, while anonymous Admin access returned 401. The public API reported no active official competition. Strict SSH attempts timed out before auth. No hosted migration or deployment ran.

## 2026-12-14 - Final-round allowance and sponsor marquee

Added the ONCE preset and final form gating, improved final-round gallery labels, dashboard submission counts and Select Top N. The 51 backend tests on disposable PostgreSQL 17 include three general round Top 10 publications, cross-round deduplication, unpublished selection exclusion, distinct final submissions, final failure recovery and concurrent/same-day/next-day rejection, independent four-way scores, a published final Top 10, three awards and winner-only PDFs. Five Admin and three frontend tests, Prisma validation, both frontend lint/type checks and production builds passed. Isolated Chromium at 390, 768 and 1440 px exercised sponsor movement, hold on hover, reduced motion, fallback/override, final eligibility, 5 MB guidance, final confirmation, shortlist controls and Judge scoring. Local screenshot files are in output/playwright/rio-final-policy.

## 2026-12-14 — Participant Updates and certificate hotfix
- Reused the verified text cast in backend/src/participant-results.ts. Weekly snapshots, final eligibility and award lookup stay scoped and authenticated.
- Updated backend/src/winner-certificate.ts to embed a TrueType subset. Checked English and Tamil in Poppler and MuPDF and preserved certificate IDs.
- Ran the PostgreSQL 17 competition fixture and event-results tests covering published weekly shortlists, private final eligibility and Top 10, published winner results, and certificate access. Registration and Admin lint, type checks and production builds and backend TypeScript and build passed.
- Built the verified source candidate on Sydney. Existing official TLS and protected-data fingerprints checked; production remains recovery-gated. The isolated registration and staff demo pages returned HTTP 200.

## 2026-12-14 — Season 2 prizes and sharing preview
Updated the landing cards and the Admin season preset. Extracted the product crops from the supplied mobile creative and placed the supplied social creative on a landscape JPEG without cropping. Frontend and Admin lint, type checks and production builds passed. A focused preset comparison confirmed that all three positions, English names and Tamil details match the public page, and the final-round ONCE setting remains in place.

## 2026-12-14 — Associate Partners heading

Changed only the sponsor heading in frontend/app/optional-sections.tsx to Associate Partners.

## 2026-12-14 — Production performance and controlled demo

- Confirmed the deployment baseline at 10f6449 and Sydney Admin/photo release at 60a8905. SSH observed a two-vCPU t3.micro, 909 MiB RAM (376 MiB available), 87% disk usage and healthy services. The official TLS session showed 3 active database connections including the audit session, max_connections=79 and a database of 10,557,107 bytes. CPU credits and RDS Console metrics were unavailable under the existing read-only role.
- Chromium verified image selection and no horizontal overflow at 1440 px and 390 px. Cold image resource sizes before and after: display logo 343,784 → 30,406 bytes, mobile hero 247,452 → 90,300, mobile About 317,982 → 194,910. The production baseline and localhost candidate navigation times used different delivery paths and are not a latency A/B.
- On the read-only completed local demo the median Dashboard, weekly shortlist, participant page, gallery API and Judge entry detail calls were 35, 34, 32, 34 and 55 ms. The gallery previously pulled full originals. Twelve representative local originals were 779,637 bytes versus 280,238 for previews, with a 40 ms median cold generation time. A staged Sydney S3 probe read a retained synthetic original (266,250 bytes, 277 ms) and generated a private preview (46,750 bytes, 143 ms cold, under 1 ms warm). These are not browser next-entry latency claims.
- Ran backend TypeScript, Prisma validation, build and PostgreSQL regression with the opt-in load profile, 54 passing tests. Registration and Admin lint, TypeScript and builds passed. The isolated load profile used the actual model, PostgreSQL, duplicate checks and temporary disk storage. At one user, 1/1 succeeded in 420 ms. At five users, 2/5 completed (3.74 completed/s in a short burst) and three received 429. p50/p95/p99 were 223/535/535 ms, including failures. Peak test-process RSS was 596,484 KiB across the fixture. Counts reconciled with no extra completed submissions or photo objects. Stopped before the next tier. No S3-backed registration capacity was measured.
- Preserved the earlier completed test event and the isolated local demo. The former has 8 participants, 12 entries, 24 image keys and 3 final award rows. Saved the exact-ID inventory in protected local storage. No hosted test records were created and no cleanup was executed.

## 2026-12-14 — Concurrent photo submissions and production test preflight

- Reproduced the registration guard with 31 distinct fixture numbers. Request 31 returned RATE_LIMITED with Retry-After. The earlier two PHOTO_UPLOAD_BUSY responses came from the two-slot website adapter. The third 429 happened during registration and had been recorded without its payload; the shared registration window was already partially consumed by the lifecycle fixture. The benchmark now starts with an independent registration router window.
- Added a FIFO queue capped at three waiters and four seconds, before multipart parsing. Queued disconnects release their place. The two processing slots, model concurrency, 5 MiB limit, participant reservations, idempotency and Nginx limits are unchanged. The official adapter skips one redundant status lookup for requests already pinned to a round; the database writer still checks that round inside the transaction.
- The actual detector, duplicate check, temporary PostgreSQL and disk-object fixture completed 1/1 at 512 ms and 5/5 at p50/p95 1056/1313 ms (3.81/s burst, 0 failures). At ten, 5/10 completed and five hit PHOTO_UPLOAD_BUSY; stopped escalation. Five-user upload p95 1120 ms. Fixture snapshots saw 11 DB sessions, 3047 CPU ms, max RSS 684960 KiB, Admin gallery JSON 99 ms and authorized Judge fixture preview 29 ms. These local bursts are not sustained AWS capacity estimates.
- Backend TypeScript, Prisma validation, build and 56 tests passed. Registration frontend lint, TypeScript and official Vercel build passed. Sydney at preflight had 387 MiB available, 234 MiB swap in use, 2.5 GB disk free, load average 0.00 and a t3.micro configuration. RDS was db.t4g.micro per the previous console and had 1 observed session of 79. CloudWatch denied credit metrics. Reclaimable review candidates include the 230 MiB npm cache and old staging directories after dependency and rollback checks; no deletion was performed.
- Production still had only the earlier completed named test event. Pause leaves the competition publicly visible and archive requires completion, so an interrupted new event cannot be hidden with the supported non-destructive controls. No test event or participant records were created. The prior exact-ID inventory stays valid subject to a fresh cleanup recheck.

## 2026-12-14 — Instagram and safe competition deactivation

Added the bilingual Instagram panel and unchanged independent required confirmation and optional photo consent. Chromium at 1440, 768 and 390 px verified the official link in a new tab, retained form values, default unchecked boxes, independent choices and no overflow. Added confirmed ADMIN-only deactivation and reactivation using migration 20261214050000_competition_deactivation, which expands only the existing status constraint. Exercised public fallback, submission closure, reactivation, published records and certificates, completion and archive in disposable PostgreSQL. Frontend lint, TypeScript and production build, backend TypeScript/build and Prisma validation passed. Sydney staging reused the existing dependency lockfile. No hosted writes or uploads were made in preflight.

### December 17 — Remove personal Instagram profile collection

Removed the bilingual form field and its validation and submission dependency, plus profile-based Admin, shortlist and award checks. Retained the required official-page follow confirmation, score ordering, manual selection, Top 10, exclusive final and certificate hold. A stale registration client may still send the old key, which is ignored, and a stale Admin client receives an empty profile array. No database migration or S3 changes are needed.

Backend build and the two targeted test suites passed (19 tests). Public frontend passed 12 tests, lint, typecheck and the official production build. Admin lint, typecheck and production build passed. Four Playwright fixture cases passed (desktop and mobile, new and returning); they intercepted all participant writes. The production custom domain returned HTTP 200. The stable Vercel URL redirected to it. Both official snapshot endpoints reported open registration, and both staff sign-in URLs returned HTTP 200. Sydney SSH, port 4000 readiness, and all four running service statuses passed. Compiled Sydney candidate files were uploaded to an inactive staging directory and all four SHA-256 sums matched. The 11:55 IST Sydney recovery point expired at 12:15 IST. The EC2 role cannot call DescribeDBInstances. Cutover, Git push and live candidate checks await fresh recovery evidence.

Sydney candidate directories were prepared without switching services. Their JavaScript syntax, staged-file integrity and the cutover script’s read-only preflight passed. The rollback keeps the prior Admin and photo releases and restores only those services. Protected fingerprints use a fixed cutoff so later registrations and submissions do not change the comparison.

## 2026-12-18 — Competition start and winner announcement date update (feature/admin-panel)

Updated `frontend/app/content.ts` (`rio2026.startsOn` and `rio2026.rounds[0].opensOn` to `2026-12-19`, `rio2026.winnersOn` to `2027-01-18`, keeping `endsOn` as `2027-01-16`), `admin/lib/rio-event-schedule.ts` (`rioEventSchedule.startsAt` and `weeks[0]` open to `2026-12-19`, `resultsAt` to `2027-01-18`, keeping `endsAt` as `2027-01-16`), and `backend/test/competition-ownership.test.mjs` (updated Round 1 opening, 22-day general-round count, and test clock dates).

Verification: `frontend` `npm run lint`, `npm run typecheck`, `npm run build`, and `node --test frontend/test/*.mjs` (12 passed) succeeded; `frontend/out/index.html` contains `19 December 2026`, `16 January 2027`, and `18 January 2027`. `admin` and `backend` checks could not run because `admin/node_modules` and `backend/node_modules` are not installed in this workspace.

## 2026-12-18 — Re-apply December 19 starting date after 79c1bab

After `79c1bab` restored December 18 openings, updated `frontend/app/content.ts` (`rio2026.startsOn` and `rio2026.rounds[0].opensOn` to `2026-12-19`), `admin/lib/rio-event-schedule.ts` (`rioEventSchedule.startsAt` and `weeks[0]` open to `2026-12-19`), and `backend/test/competition-ownership.test.mjs` (updated December 18 references to December 19 and 23-day count to 22).

Verification: `frontend` `npm run lint`, `npm run typecheck`, `npm run build`, and `node --test frontend/test/*.mjs` (12 passed) succeeded; `frontend/out/index.html` contains `19 December 2026`, `16 January 2027`, and `18 January 2027`. `admin` and `backend` checks did not run (`node_modules` not installed).

## 2026-12-19 — Railway backend deployment preparation (development)

Updated `backend/src/backend-config.ts`, `server.ts`, `admin-auth.ts`, `admin-server.ts`, `private-registration-server.ts`, `private-photo-storage.ts`, `admin-images.ts`, and `sponsor-storage.ts` for Railway compatibility while preserving EC2 defaults and RDS TLS verification.

Verification: `cd backend && npm ci && npm run typecheck && npm run build && npm test` passed (43 passed, 0 failed, 3 skipped because `RIO_PRIVATE_TEST_PG_BIN` is unset). Nothing was pushed or deployed.

## 2026-12-19 — Railway compatibility for private-website-adapter.ts (development)

Updated `backend/src/private-website-adapter.ts` to support `HOST=0.0.0.0` (with `127.0.0.1` default preserved), dynamic `PORT`, `.railway.internal` HTTP upstream URLs (`RIO_PRIVATE_API_BASE_URL` / `RIO_PRIVATE_API_ORIGIN`) when `HOST=0.0.0.0`, and inline env fallbacks for `RIO_PRIVATE_OPERATOR_TOKEN`, `RIO_REGISTRATION_PROXY_TOKEN`, and `RIO_WEBSITE_RETURNING_KEY`. Added Railway and EC2 compatibility assertions in `backend/test/private-website-adapter.test.mjs`.

Verification: `cd backend && npm run typecheck && npm run build && npm test` passed (43 passed, 0 failed, 3 skipped because `RIO_PRIVATE_TEST_PG_BIN` is unset). Nothing was committed, pushed, or deployed.

## 2026-12-19 — Safe startup error allowlist in private-registration-server.ts

Updated `backend/src/private-registration-server.ts` `import.meta.main` error handling to log allowlisted configuration error messages (`RIO registration startup: <message>`) while falling back to the generic message for any other error.

## 2026-12-19 — Read-only AWS RDS registration connectivity diagnostic

Added `backend/src/diagnostics/check-registration-rds.ts`, `diagnostic:registration-rds` script in `backend/package.json`, and `backend/test/check-registration-rds.test.mjs`. Reuses `sydneyRdsDatabase(process.env, "rio_official_photo_writer")` with `PrismaClient`/`PrismaPg`, 5s timeouts, `SELECT 1`, and sanitized failure categories without printing secrets or raw errors.

Verification: `cd backend && npm run typecheck && npm run build && npm test` passed (45 passed, 0 failed, 3 skipped because `RIO_PRIVATE_TEST_PG_BIN` is unset). Not executed against the official database; nothing committed or pushed.

## 2026-12-19 — SSH local-port-forward tunnel for rio-registration on Railway

Added `backend/nixpacks.toml` (`openssh-client`), `backend/src/rds-ssh-tunnel.ts` (0600 temp key + ED25519 `known_hosts` pinning, `StrictHostKeyChecking=yes`, `ExitOnForwardFailure=yes`, `BatchMode=yes`, keepalive, bounded reconnect, fail-closed shutdown, and exit cleanup), `RIO_RDS_SSH_TUNNEL` + `ssl.servername` in `backend/src/backend-config.ts`, and tunnel integration in `backend/src/private-registration-server.ts`, with unit tests in `backend/test/rds-ssh-tunnel.test.mjs`.

## 2026-12-19 — Railpack V3 readiness and SSH tunnel race fixes

Replaced `backend/nixpacks.toml` with `backend/railpack.json` (`deploy.aptPackages: ["openssh-client"]`) for Railpack V3 runtime image compatibility. Updated `backend/src/rds-ssh-tunnel.ts` with `/usr/bin/ssh` resolution, `ChildProcess` `error` event handling (`RDS SSH client unavailable`), and `stopping` checks during startup/reconnect. Updated `backend/src/private-registration-server.ts` with `closeIdleConnections?.()` and a 5s forced exit timer on fatal tunnel loss.

Verification: `cd backend && npm run typecheck && npm run build && test -f dist/private-registration-server.js && npm test` passed (51 passed, 0 failed, 3 skipped because `RIO_PRIVATE_TEST_PG_BIN` is unset). Nothing pushed or deployed.

## 2026-12-19 — Local registration photo limit

Raised the private registration upload maximum from 10 MiB to 50 MiB per photo. Updated the form's dynamic size validation and Tamil message. The two-photo multipart bound is 101 MiB. The normal hosted limit remains 5 MiB unless its existing gateway readiness gate is enabled. `cd frontend && npm.cmd run lint`, `npm.cmd run typecheck` and `npm.cmd run build` passed. Backend `npm.cmd run typecheck` and `npm.cmd run build` were attempted but blocked because the Prisma CLI is not installed (`prisma` not recognized). The user subsequently authorized a push to `origin/development`; no gateway settings, cloud resources or deployments were changed.

## 2026-12-19 — SSH tunnel integration for admin-server.ts on Railway

Updated `backend/src/admin-server.ts` to reuse `resolveRdsSshTunnelConfig()` and `startRdsSshTunnel()` from `backend/src/rds-ssh-tunnel.ts` when `RIO_RDS_SSH_TUNNEL=true`, starting the tunnel before `db` and `judging` Prisma clients and cleaning up on `SIGINT`, `SIGTERM`, startup failure, server error, or fatal tunnel loss. Added lifecycle tests in `backend/test/admin-server-tunnel.test.mjs`.

## 2026-12-19 — Narrow GET /api/event/winners proxy in private-website-adapter.ts

Added a GET-only `/api/event/winners` proxy (preserving `workflow=1`) in `backend/src/private-website-adapter.ts` using `RIO_ADMIN_API_BASE_URL` with `parseInternalHttpOrigin`, a 5s timeout, `405` for non-GET methods, and sanitized `503` responses. Added unit tests in `backend/test/private-website-adapter.test.mjs`.

## 2026-12-21 — Meta Pixel on public frontend

Added Meta Pixel (`2209604346605021`) via `next/script` (`strategy="afterInteractive"`) and `<noscript>` fallback in `frontend/app/layout.tsx`, and updated `connect-src` in `frontend/next.config.ts` to allow `https://www.facebook.com` and `https://connect.facebook.net`.

Verification: `cd frontend && npm run lint && npm run typecheck && npm run build` and `node --test frontend/test/*.mjs` (12 passed) succeeded. Nothing committed, pushed, or deployed.

## 2026-12-21 — Configurable 20 MiB photo upload limit

Replaced the 50 MiB photo limit with a validated configuration (`RIO_PHOTO_LIMIT_MB`: `"5"` default, `"20"` for 20 MiB, failing closed on any other value or `RIO_LARGE_PHOTO_GATEWAY_READY=true`) in `backend/src/photo-upload-limits.ts`, `backend/src/private-website-adapter.ts`, and `backend/src/private-registration-server.ts`. Adjusted upload timeouts in `frontend/app/registration.tsx` (`30_000` ms person check, `60_000` ms submission), `backend/src/private-website-adapter.ts` (`25_000` ms person check, `50_000` ms upload, `65_000` ms `server.requestTimeout`), `backend/src/private-registration-server.ts` (`55_000` ms `server.requestTimeout`), and `backend/src/private-photo-storage.ts` (`20_000` ms `PutObjectCommand`). Added tests for boundary sizes, two 20 MiB photos, mismatch, timeout, and 50 MiB rejection in `backend/test/private-website-adapter.test.mjs`.

Verification: `cd backend && npm run typecheck && npm run build && npm test` (58 passed, 0 failed, 3 skipped requiring `RIO_PRIVATE_TEST_PG_BIN`); `cd frontend && npm run lint && npm run typecheck && npm run build` and `node --test frontend/test/*.mjs` (12 passed). Nothing committed, pushed, or deployed.

## 2026-12-21 — Photo upload UI polish

Updated `frontend/app/registration.tsx` and `frontend/app/globals.css` to improve the Kolam Photo and Person with Kolam upload experience: added MB file-size display (`formatFileSizeMb`), clearer "Choose Photo" / "Change Photo" and "Remove Photo" actions (44px touch targets), framed `84x60` thumbnails, specific unsupported-format/empty/oversized validation messages, and an indeterminate upload/check progress bar (with `prefers-reduced-motion` support) without inventing byte percentages. Dynamic `maximumPhotoBytes` (5 MiB default, 20 MiB when advertised by `/api/private-test/status`), registration fields, and returning-code workflow remain unchanged.

Verification: `cd frontend && npm run lint && npm run typecheck && npm run build` and `node --test frontend/test/*.mjs` (12 passed) succeeded. Nothing committed, pushed, or deployed.

## 2026-12-21 — Byte-for-byte original photo preservation & 50 MP support

Preserved uploaded JPEG/PNG bytes verbatim in S3 by removing `image.rotate().toFormat(format).toBuffer()` from `decodePhoto()` in `backend/src/private-photo-routes.ts` and computing `sha256` directly on `photo.body`. Added `maximumPhotoPixels = 50_000_000` in `backend/src/photo-upload-limits.ts`, updated `decodePhoto()` and `detectPerson()` (`backend/src/person-photo.ts`) with `failOn: "error"` and `.rotate()` for EXIF-oriented perceptual hashing and YOLOX input without mutating originals, and updated `backend/src/admin-images.ts` to support up to `20 MiB` / `50 MP` previews (`8000ms` S3 fetch and queue wait) while leaving sponsor logos (`competition-sponsors.ts`) at 16 MP. Added `backend/test/original-photo-preservation.test.mjs`.

Verification: `cd backend && npm run typecheck && npm run build && npm test` (64 passed, 0 failed, 3 skipped requiring `RIO_PRIVATE_TEST_PG_BIN`). Nothing committed, pushed, or deployed.

## 2026-12-21 — Judge Panel image enlargement optimization (`variant=view`)

Added `variant=view` in `backend/src/admin-images.ts` and `backend/src/admin-read.ts` to serve a 2048px WebP viewing image (`quality: 82`, `<= 768 KB`, 32-entry LRU cache, request deduplication, 50 MP / 20 MiB bounds, `Cache-Control: private, no-store`, and `503 IMAGE_PREVIEW_UNAVAILABLE` on failure rather than falling back to the full original). Updated `admin/app/api/admin/[...path]/route.ts` to forward `variant=view` (with `10_000ms` timeout) and `admin/components/live.tsx` + `admin/app/globals.css` to load `variant=view` on Enlarge with loading status, retry, Fit / Zoom 2× controls, and an explicit "View Original (Full Resolution)" link. Added unit tests in `backend/test/admin.test.mjs`.

Verification: `cd backend && npm run typecheck && npm run build && npm test` (69 passed, 0 failed, 3 skipped requiring `RIO_PRIVATE_TEST_PG_BIN`). In `admin/`, `admin/node_modules` is not installed locally so `lint`/`typecheck`/`build` and `standalone.test.mjs` could not run; the 4 non-Next unit tests in `admin/test/*.mjs` passed. Nothing committed, pushed, or deployed.

## 2026-12-22 — Weekly Judging / Scoring page performance optimization

Scoped `judgeReadScope` in `backend/src/judging.ts` to server-validated `competitionId` and assigned `roundIds` (skipping `finalized` queries when unassigned and removing the unscoped full-table `DISTINCT ON` scan). Updated `backend/src/admin-read.ts` to parallelize `count` and `findMany` via `Promise.all` on `/participants` and `/submissions`, and to compute `reviewCounts: { reviewed, pending }` directly in `GET /submissions` for judges. Updated `admin/lib/api.ts` and `admin/components/submission-gallery.tsx` to eliminate the two extra `/submissions?limit=1` counter requests and start `/submissions` in parallel with `/rounds` when `weeklyScoring` or `selectedWeek` is known. Added tests in `backend/test/admin.test.mjs`.

Verification: `cd backend && npm run typecheck && npm run build && npm test` (71 passed, 0 failed, 3 skipped requiring `RIO_PRIVATE_TEST_PG_BIN`); `cd admin && npm run lint && npm run typecheck && npm run build && node --test test/*.mjs` (5 passed, 0 failed). Nothing committed, pushed, or deployed.

## 2026-12-22 — Meta Pixel explicit consent gating & Lead event

Replaced the unconditional Meta Pixel script and `<noscript>` fallback in `frontend/app/layout.tsx` with explicit opt-in ad-measurement consent (`rio-ad-consent-v1`) in `frontend/lib/meta-pixel.ts` and `frontend/app/meta-pixel.tsx`, keeping Clarity's `rio-analytics-consent-v1` separate. Added same-tab homepage consent sequencing (`rio-analytics-consent-updated` in `frontend/app/clarity-consent.tsx` + `shouldShowAdConsentBanner`) without overlapping or auto-granting, plus a persistent `Ad consent settings` control (`choice !== undefined`) supporting same-tab withdrawal (`fbq("consent", "revoke")`) and re-consent (`fbq("consent", "grant")`) while preserving the loaded Pixel instance and preventing duplicate `init`, `PageView`, or `Lead` events without reloading an active registration form. Updated `frontend/app/registration.tsx` to fire `fbq("track", "Lead")` via `createLeadTracker()` only after confirmed backend submission and explicit ad consent, with duplicate suppression per `submissionId` and zero PII/metadata. Added unit tests in `frontend/test/meta-pixel.test.mjs`.

Verification: `cd frontend && npm run lint && npm run typecheck && npm run build`, `node --test frontend/test/*.mjs` (17 passed, 0 failed), and `git diff --check` succeeded. Nothing committed, pushed, or deployed.

## 2026-12-22 — Dedicated `/thank-you` page & inline Meta Pixel consent checkbox

Added `frontend/lib/thank-you-handoff.ts`, `frontend/app/thank-you/page.tsx`, and `frontend/app/thank-you/thank-you-client.tsx` to display bilingual Registration ID, Submission ID, Private Returning Code (with copy buttons and instructions), client-side `.txt` confirmation download, and safe fallback for direct/expired visits without firing `Lead`. Updated `frontend/app/registration.tsx` to redirect via `router.push("/thank-you")` only after backend-confirmed photo submission, and added `sessionStorage` Lead deduplication (`rio-meta-pixel-fired-leads-v1`) in `frontend/lib/meta-pixel.ts`. Removed the Meta Pixel popup, compact banner, and floating pill from `frontend/app/meta-pixel.tsx` and `frontend/app/globals.css`; integrated an optional, unchecked-by-default `adMeasurementConsent` checkbox in `frontend/app/registration.tsx` and an inline `AdConsentPreference` control in `frontend/app/competition-landing.tsx` and `frontend/app/thank-you/thank-you-client.tsx`. Updated unit tests in `frontend/test/thank-you-handoff.test.mjs` and `frontend/test/meta-pixel.test.mjs`.

Verification: `cd frontend && npm run lint && npm run typecheck && npm run build` and `node --test frontend/test/*.mjs` (20 passed, 0 failed, 0 skipped) succeeded. Nothing committed, pushed, or deployed.

## 2026-12-22 — Returning-participant lookup (Registration ID + mobile) & Admin daily submission history

Removed visible private returning-code inputs, `<ReturningCodeRecovery />`, and `/thank-you` code display from `frontend/app/registration.tsx`, `frontend/app/participant-updates.tsx`, `frontend/app/thank-you/thank-you-client.tsx`, and `frontend/lib/thank-you-handoff.ts`. Both "Submit Another Kolam" and "Participant Updates & Certificates" now require `Registration ID` + registered mobile number. Updated `backend/src/private-website-adapter.ts` to validate `(Registration ID, mobile)` with per-IP rate limiting (`enforceLookupRateLimit`), generic `401` errors, `X-RIO-Participant-Id` upload verification, and blocked unauthenticated `profile` mutations on `/member-status`, while preserving returning-code DB records and legacy compatibility. Updated `backend/src/admin-read.ts`, `admin/lib/api.ts`, and `admin/components/participant-details.tsx` to return `entryKey` and `totalPhotos` and group participant submissions by IST date (newest first) with total submission and photograph counts. Added tests in `backend/test/private-website-adapter.test.mjs` and `backend/test/admin.test.mjs`.

## 2026-12-22 — Approved automatic Meta Pixel tracking for eligible competition routes

Updated `frontend/lib/meta-pixel.ts`, `frontend/app/meta-pixel.tsx`, and `frontend/app/registration.tsx` to authorize Meta Pixel (`2209604346605021`) on `https://event.riochildrenshospital.com` across `/`, `/registration`, and `/thank-you` (while respecting any explicit `declined` state in `rio-ad-consent-v1`). Added `createPageViewTracker()` with `usePathname()` to fire `PageView` once per eligible route navigation without re-render duplicates, and preserved `createLeadTracker()` deduplication, `/thank-you` redirect on confirmed photo submission, and zero-PII Meta calls. Updated `frontend/test/meta-pixel.test.mjs`.

## 2026-12-22 — Remove visible Meta advertising-consent controls

Removed `AdConsentPreference` from `frontend/app/competition-landing.tsx` and `frontend/app/thank-you/thank-you-client.tsx`, removed the `adMeasurementConsent` checkbox and obsolete consent state/handlers from `frontend/app/registration.tsx`, removed `AdConsentPreference`/`applyAdConsentChoice` from `frontend/app/meta-pixel.tsx`, and removed `.footer-ad-consent` from `frontend/app/globals.css`. Preserved `MetaPixelConsent`, `rio-ad-consent-v1` fail-closed gating, `createLeadTracker()` deduplication, `/thank-you` redirect on confirmed photo submission, and competition terms/photo/eligibility checkboxes. Documented the resulting compliance limitation: without a visible opt-in UI, new visitors cannot grant `rio-ad-consent-v1`, so Meta Pixel does not activate for them.

Verification: `cd frontend && npm run lint && npm run typecheck && npm run build` and `node --test frontend/test/*.mjs` (20 passed, 0 failed, 0 skipped) succeeded. Nothing committed, pushed, or deployed.

## 2026-12-22 — Returning-participant lookup (Registration ID + mobile) & Admin daily submission history

Removed visible private returning-code inputs, `<ReturningCodeRecovery />`, and `/thank-you` code display from `frontend/app/registration.tsx`, `frontend/app/participant-updates.tsx`, `frontend/app/thank-you/thank-you-client.tsx`, and `frontend/lib/thank-you-handoff.ts`. Both "Submit Another Kolam" and "Participant Updates & Certificates" now require `Registration ID` + registered mobile number. Updated `backend/src/private-website-adapter.ts` to validate `(Registration ID, mobile)` with per-IP rate limiting (`enforceLookupRateLimit`), generic `401` errors, `X-RIO-Participant-Id` upload verification, and blocked unauthenticated `profile` mutations on `/member-status`, while preserving returning-code DB records and legacy compatibility. Updated `backend/src/admin-read.ts`, `admin/lib/api.ts`, and `admin/components/participant-details.tsx` to return `entryKey` and `totalPhotos` and group participant submissions by IST date (newest first) with total submission and photograph counts. Added tests in `backend/test/private-website-adapter.test.mjs` and `backend/test/admin.test.mjs`.

## 2026-12-22 — Approved automatic Meta Pixel tracking for eligible competition routes

Updated `frontend/lib/meta-pixel.ts`, `frontend/app/meta-pixel.tsx`, and `frontend/app/registration.tsx` to authorize Meta Pixel (`2209604346605021`) on `https://event.riochildrenshospital.com` across `/`, `/registration`, and `/thank-you` (while respecting any explicit `declined` state in `rio-ad-consent-v1`). Added `createPageViewTracker()` with `usePathname()` to fire `PageView` once per eligible route navigation without re-render duplicates, and preserved `createLeadTracker()` deduplication, `/thank-you` redirect on confirmed photo submission, and zero-PII Meta calls. Updated `frontend/test/meta-pixel.test.mjs`.
