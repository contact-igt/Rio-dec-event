# Phase 10 — Certificates Notifications
Authorization: approved for local website notifications and private PDF downloads. Implemented — Awaiting Review locally. Approved production eligibility and certificate design remain pending.
## Read first
AGENTS.md and relevant docs: 11-Automation-Workflow, 12-Security-Requirements.
## Implementation
Show registration and submission confirmations and participant-specific winner and certificate updates on the website. Verify normalized mobile and the existing private returning code before returning updates or a PDF. Generate the PDF on demand with pdf-lib and ship no external delivery or notification provider. The current PDF presents the registration reference, week and award where applicable. Localized typography, names, and final artwork await the approved template.
## Restrictions
No unapproved messaging, live sends or fabricated certificates; no AI needed for PDF.
## Acceptance and testing
Verify identity authorization, eligibility, PDF responses, and repeat downloads. Tamil layout is pending the approved multilingual design.
## Handoff
Report changed files, commands and actual test results, unresolved decisions and manual setup. Update progress; stop before next phase.
