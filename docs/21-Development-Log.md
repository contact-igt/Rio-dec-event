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
