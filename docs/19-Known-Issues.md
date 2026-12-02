# Known issues and blockers

> Planning reference only. Future requirements and technical designs are not implementation approval. See [[20-Approval-Gates]]. Only landing page UI is currently authorized.

Future implementation decisions: exact round schedule, client assets, judging rubric, tie and repeat winner policies, certificate eligibility, provider/budget/access approvals. AI accuracy unmeasured, previous images not yet supplied. OTP and WhatsApp setup may require lead time. Deadline tight; manual fallback required. Record new issues with severity, reproduction, owner, status and resolution evidence.

## Phase 02 review limitations
- Registration tools are local previews. Terms acceptance currently previews the competition rules until approved terms are supplied. Submission remains disabled.
- Confirmed campaign copy and the public schedule and prize placeholders are visible. The prior event gallery and potential sponsor are hidden while assets and approval are pending. See the [[02-Client-Requirements]] checklist.
- A licensed Proxima Nova font file was not supplied. The campaign bundles the verified Mulish fallback and Montserrat locally.
- ESLint 9 remains in use because the current Next ESLint configuration includes import and JSX accessibility plugins whose published peer ranges end at ESLint 9.

## Redesign review notes

- The single closing registration form retains local fields and photos within the page. The preview clears on reload and keeps first-time and returning drafts separate. The terms control previews the campaign rules while final terms are pending.
- The courtyard art is decorative. The two matched submission examples still need approved photographs of the same Kolam showing the participant's name and the participant beside it. The sponsor and previous competition gallery are still hidden pending confirmation.
