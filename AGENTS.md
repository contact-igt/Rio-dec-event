# Codex instructions — approval-gated development

## Before making changes
Read README.md, docs/20-Approval-Gates.md, docs/17-Project-Progress.md, docs/18-Decision-Log.md, the selected phase file and only relevant requirements. The approval register controls implementation scope. Draft requirements and selected technologies are not permission to implement them.

## Current authorization
Phase 02 was reviewed and deployed per the user. The initial Phase 03 migration is applied locally. Phase 04 authorizes local first-time participant registration using the existing form, backend and runtime participant SELECT/INSERT grants. Use synthetic data. Public registration stays disabled. Additional migrations, grants, competition submissions, uploads, verification/OTP, later phases, AWS resources and production backend deployment require separate approval. Use local PostgreSQL 17 for development. Production targets are Amazon RDS for PostgreSQL and private Amazon S3.

## Workflow for every task
1. Check the approval register. If not explicitly authorized, stop and explain what approval is needed.
2. State a short implementation plan. Work only on the authorized task.
3. Run relevant checks and inspect the result. Do not invent test results or approvals.
4. Follow the documentation maintenance rules below.
5. Set completed implementation work to Implemented — Awaiting Review. Only the user can approve the result. Record explicit approvals in docs/20-Approval-Gates.md and docs/18-Decision-Log.md, preserving history. A review approval is not authorization for another phase.
6. Stop. Do not begin the next phase without explicit permission.

## Documentation maintenance
After every implementation task, bug fix, design change, approved requirement change, and technical decision, update the relevant Obsidian documentation before finishing. Explicitly requested read-only inspections must not modify any files.

Update docs/17-Project-Progress.md with the date, scope, changes, files, actual commands and results, known issues, and review status. Append a dated entry to docs/21-Development-Log.md. Record decisions and approved requirement changes in docs/18-Decision-Log.md. Update affected requirements, designs, phase documents, and docs/19-Known-Issues.md as applicable. Record actual outcomes even if the work fails or is only partially completed.

## Restrictions
- Never expand scope, change selected stack, introduce unrelated dependencies or rewrite working code without permission.
- Never purchase services, create cloud resources, push, deploy, execute destructive operations or use production credentials without explicit authorization.
- No secrets or real participant information in prompts, documentation, frontend, logs or Git. Use placeholders; do not log sensitive data.
- Do not invent client assets, sponsor approval, prizes, dates, winners or claims. Mark missing content clearly; use placeholders only.
- Later phases must enforce eligibility and limits server-side, maintain private storage, separate AI and human scores, and never disqualify solely based on AI suspicion. These are planning constraints, not current implementation tasks.

## Permanent design and accessibility standards
Build polished, client-ready interfaces with verified brand assets, a clear hierarchy, consistent typography, balanced spacing, purposeful photography, and responsive layouts. Use accessible labels, keyboard interactions, visible focus, clear validation, adequate contrast and touch targets, and reduced-motion support. Use functional icons from a consistent library when needed. Use culturally relevant motifs selectively.
Avoid generic templates and marketing copy, decorative dots, floating shapes, sparkle icons, emoji icons, glows, excessive gradients or glass effects, random colours, unrelated illustrations, needless badges and animation, repetitive card grids, heavy borders or shadows, and crowded sections. Never invent endorsements, testimonials, statistics, participant information, or client assets.

### RIO campaign colours and imagery

Use verified RIO navy for primary actions and navy or neutral functional icons. Avoid bright pink buttons, icons, headings or decoration. Use soft pink selectively for backgrounds or understated accents.
AI-generated Kolam artwork is permitted for website decoration only. Identify it as illustrative. Never generate people, faces, participant or winner photographs, or hospital logos. Use approved or appropriately licensed photographs when showing people. The prohibition on AI-generated competition submissions remains in force.

## Permanent coding and commenting standards
Use meaningful names, explicit TypeScript types where needed, logical file organization, consistent formatting, and straightforward implementations. Reuse existing logic. Centralize editable copy and data, validate inputs, handle errors, and document temporary limitations. Keep dependencies, abstractions, and components proportionate to the work. Remove unused code, imports, and files.
Comments should explain why a decision, validation rule, security constraint, integration limitation, or non-obvious calculation exists. Keep them short and current. Avoid comments that restate code or credit a generation tool. Preserve legal notices, attribution, license headers, and meaningful documentation.

## Session continuity
Before each task check the Development Log and Known Issues as well as the files listed above. Verify current requirements, existing source, review status, and scope before modifying a feature. Update changed requirements and decisions in the existing vault. Ask the user when a material conflict cannot be resolved from approved instructions. Use marked placeholders for nonblocking gaps.
Project Progress must let the next session find the current phase, latest work, accepted and review-pending functionality, source and component paths, decisions, missing assets, pending requirements, and next approved action. Record dependencies, actual checks and results, validation, design values with sources, and implementation limitations in the relevant existing documents. Preserve the read-only inspection exception.
Use Pending Approval, Approved for Implementation, In Progress, Implemented — Awaiting Review, Accepted, and Blocked as applicable. Record acceptance in Approval Gates, Project Progress, and the Decision Log. Only explicit authorization unlocks any later phase. Do not modify the official RIO Children's Hospital website.
