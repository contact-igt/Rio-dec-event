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
