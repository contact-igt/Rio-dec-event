# Phase 02 — Landing Page
Delivery is Accepted and deployed on company Vercel per the user. The registration form remains a preview.

## Read first
AGENTS.md, docs/20-Approval-Gates.md, docs/07-UI-UX-Requirements.md and docs/03-Technology-Stack.md.

## Implementation
- Inspect existing files; initialize minimal Next.js/React/TypeScript/Tailwind frontend only if needed.
- Build responsive public landing page: hero, competition details, eligibility, prizes, schedule, participation instructions, registration CTA, terms and contact; reserve a weekly winners section with a clear not-yet-announced state.
- Registration and repeat submission form controls may be visual only, with two image input previews where needed. Clearly indicate submission is not connected. No fake confirmation, IDs, or actual data collection.
- Use client-supplied assets if available. Do not invent sponsor approval, rules, prizes or exact dates. Use marked placeholders where assets are missing.

## Restrictions
No backend, database, cloud storage, OTP, admin panel, AI, winner management, certificate generation, notifications or deployment. No unrelated dependencies or changes. No real participant data.

## Acceptance checks
Mobile and desktop layouts, CTA navigation, accessible form labels, local preview behavior, no fake successful submissions. Run available lint/typecheck/build checks; report actual results. User reviews final design before acceptance.

## Handoff
Update progress, append development log and record any issues. Mark completed implementation as Implemented — Awaiting Review. Stop after this task.

## Current campaign brief and restrictions
Build the RIO Margazhi Kolam Competition 2026 landing page for RIO Children's Hospital, with a December 16, 2026 launch and three weekly rounds. Use the actual hospital brand and a distinct implementation informed by the Prenatal Yoga reference layout. See [[07-UI-UX-Requirements]], [[09-Competition-Rules]], and [[14-Testing-Plan]]. Registration and returning submission are local previews. The WhatsApp number is the only contact-number field in Phase 02. Enforce ages 18 through 60 inclusive. Show prizes and schedule placeholders, keep unconfirmed sponsor and previous photographs hidden, and omit unpublished legal links. Do not publish the unfinished form or modify the hospital site.

## Approved local redesign

Use navy primary actions and the existing RIO branding. Preserve the exact approved competition copy and placeholders. Decorative Kolam imagery may be generated and must be identified as illustrative. Use licensed real photos where people appear. Place the compact registration component in the closing section only, with a page-local draft for each mode. Keep local previews, field validation and disabled submission. Verify the hero and closing form across devices, CTA scrolling and photo controls, sticky navigation, FAQ, winner tabs and overflow. Capture desktop and mobile screenshots.

Use a tighter responsive crop of the existing hero artwork. Frame the Kolam close to the right edge on desktop and tablet and keep the full motif in view in the stacked mobile image. Preserve the left readability gradient, hero dimensions and content, and check for horizontal overflow.

## 2026-12-12 — Public hero and closed registration form

The hero displays the English title and hospital presenter. The registration form remains visible when no competition is active or an entry window is closed. Submit shows the closed-window message while the page keeps recovery, participant results and certificates accessible.

## 2026-12-12 — Official contact and draft saves

The footer and floating contact controls share the official competition number. The registration section has an Enquire on WhatsApp button using the same contact configuration.

## 2026-12-12 — Sponsor, prize and contact presentation

The floating contact icons and footer retain +91 76390 75222. The duplicate registration WhatsApp button is removed. Sponsors use compact logo tiles and an on-demand name and optional website. Prizes retain actual ranks and show available details and configured gift hampers.

## 2026-12-12 — Recovery and final UI corrections

The sponsors carousel uses one rendered card per configured record and centres a sole sponsor. Rewards are labelled by position and configured type; only explicitly marked cash is formatted as INR. Published winner names require documented consent. Forgot Returning Code accepts just an editable WhatsApp number.

## 2026-12-12 - Public landing page registration and Tamil copy

Registration fields, upload controls and returning-participant inputs use a single full-width column on mobile and tablet through 780 px. Tamil follows English on the form, receipt and rules, using a self-hosted font. All rules remain available in the existing dialog.

## 2026-12-12 - Bilingual public landing page refinement

Bilingual public registration and terms use a shared English-first layout. Controls wrap within their containers and photo status has its own row. The single-column mobile and tablet grids and two-column desktop grids are retained.

## 2026-12-12 - Compact bilingual registration controls

Routine controls and file technical labels appear in English. Important participant content stays bilingual. Desktop photo cards share aligned control and status rows and mobile and tablet photo cards remain stacked.

## 2026-12-12 - Bilingual public judging criteria

Public judging criteria show each English title and description with the corresponding Tamil. Existing icons, arrangement, colors and percentage weights are retained.

## 2026-12-12 - Compact public registration form

The registration heading leads directly into the form. The upload section displays one shared format and size note. The compact form keeps the two-column desktop layout and stacked tablet and mobile layout.

## 2026-12-14 - Client revision phase 1 public landing page

The Phase 1 local public checkpoint captures the updated calendar, bilingual title and rules, local approved sponsor assets and four-criterion presentation. General rounds run Dec 16-26, Dec 27-Jan 2 and Jan 3-9. Shortlists are Dec 27, Jan 3 and Jan 10. The exclusive final is Jan 11-15, the final top ten are selected Jan 16 and winners are announced Jan 17. Existing publication payloads and registration gates are preserved. The backend must expose configured shortlist caps and final milestones for reusable competitions in Phase 2.
