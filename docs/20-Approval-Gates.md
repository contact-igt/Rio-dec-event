# Approval register — source of truth

Updated 2026-12-03. Phase 04 local first-time registration is Accepted. The Sydney RDS Phase 1 private health/readiness deployment is complete and verified by the user.

| Item | Authorization | Delivery status |
|---|---|---|
| Core technology stack | Selected by user | External services pending |
| Minimal frontend setup | Approved for Implementation as needed for the landing page | Implemented — Awaiting Review |
| Public landing page UI | Approved for Implementation | Accepted and deployed per user report |
| Full project/backend setup | Pending Approval (locked) | Not started |
| Phase 03 local backend, Prisma, draft SQL and storage planning | Approved for Implementation | Implemented — Awaiting Review |
| Local database connectivity check | Approved with secure local credentials | Verified via Prisma readiness and read-only runtime connection |
| Initial local migration `20261202000000_initial_core` | Executed manually by the user | Applied per user, resulting structure verified |
| Temporary Sydney EC2, private RDS and private S3 setup | Supervisor approval reported by user | Provisioned and manually verified by user |
| Sydney runtime/migration roles and initial RDS migration | Performed manually by user | Applied and verified per user |
| Sydney Phase 1 RDS runtime privilege reduction and private EC2 health/readiness deployment | Performed and verified by the user | Completed for loopback health/readiness only |
| Private Sydney registration code, disposable local validation and manual runbook | Approved for Implementation | Implemented — Awaiting Review |
| Private Sydney deployment and cloud tests, operator access, test window, RDS login/grants and cleanup ownership | Pending Approval (locked) | Not started |
| Other RDS grant changes and migrations, public backend deployment, frontend API integration and S3 application integration | Pending Approval (locked) | Not started |
| Further AWS provisioning and Mumbai cutover | Pending Approval (locked) | Not started |
| Local participant registration and existing form integration | Approved for Implementation | Accepted, manual end-to-end review passed |
| Local registration confirmation correction | Approved for Implementation | Implemented — Awaiting Review |
| Public registration, returning verification, OTP and competition submissions | Pending Approval (locked) | Not started |
| Admin dashboard | Pending Approval (locked) | Not started |
| Image validation | Pending Approval (locked) | Not started |
| AI feasibility and integration | Pending Approval (locked) | Not started |
| Weekly ranking | Pending Approval (locked) | Not started |
| Winner management | Pending Approval (locked) | Not started |
| Certificates and notifications | Pending Approval (locked) | Not started |
| Production testing/deployment | Pending Approval (locked) | Not started |

## Approval protocol
Only an explicit user message authorizes a new task. Record its date, exact scope and any constraints here and in the decision log. Do not infer authorization from completion, documentation, or acceptance of the tech stack. After implementing, record review pending; only explicit user acceptance changes review status to Accepted. Keep all other rows locked. No automatic transition.

## History
- 2026-11-30: User authorized landing page first, accepted tech stack, and instructed that all other functionality remain unapproved until explicitly approved.
- 2026-11-30: Phase 02 frontend and essential setup completed and checked locally. Delivery status is Implemented — Awaiting Review. No acceptance or additional phase approval has been granted.
- 2026-11-30: User authorized the local Phase 02 redesign only. The redesigned page, including a second frontend registration form and shared local draft, is Implemented — Awaiting Review. Every later phase remains pending explicit approval.

- 2026-12-02: Supervisor feedback authorized the landing-page single-form correction. Delivery remains Implemented — Awaiting Review. Other phases remain locked.
- 2026-12-02: User authorized a Phase 02 visual correction limited to the existing hero artwork positioning and zoom. Delivery remains Implemented — Awaiting Review. Other phases remain locked.
- 2026-12-02: The user authorized a tighter Phase 02 crop of the existing hero artwork. Delivery is Implemented — Awaiting Review.

- 2026-12-02: The user confirmed Phase 02 review and Vercel deployment and authorized the local Phase 03 foundation with draft SQL for review.

- 2026-12-02: The user reported successful initial local migration and receipt of AWS account access. Catalog verification passed. Further migrations, grants and AWS work still require explicit approval.
- 2026-12-02: The user authorized local first-time registration and reported granting SELECT and INSERT on `public.participants` to `rio_runtime`. The completed local flow awaits review.
- 2026-12-02: The user confirmed a successful manual frontend registration and verified the PostgreSQL row in pgAdmin. The local registration review passed. AWS provisioning and integration require separate approval.
- 2026-12-02: The user authorized the local success confirmation correction and requested documentation of the future weekly workflow. The correction is awaiting review. Returning verification, weekly entries, photo uploads and AWS provisioning remain pending separate approval.
- 2026-12-02: The user reported supervisor approval and completed infrastructure setup in temporary Sydney. The current authorization covers documentation and an integration runbook. Remote execution, database changes and deployment remain pending approval.
- 2026-12-02: The user authorized the two pre-commit fixes. Both fixes are Implemented — Awaiting Review. Commit, deployment and RDS registration remain outside this authorization.
- 2026-12-03: The user reports completing the EC2 build and Sydney RDS roles, TLS checks and initial migration. The user authorized documentation and planning only. Application changes, grant changes, migration and service deployment require further approval.
- 2026-12-03: The user authorized Phase 1 implementation and local validation of the Sydney RDS health/readiness profile. Grant changes, remote execution, deployment and registration on RDS remain locked.
- 2026-12-03: The user confirmed the health-only release, runtime privilege reduction and live loopback checks. Registration returned HTTP 404. Further deployment and integration remain subject to the gates above.
- 2026-12-03: The user requested a documentation plan for private synthetic registration testing. Approval is required before code, SSH, service, database or test execution changes.
- 2026-12-03: The user approved only private registration implementation, isolated local verification and manual instructions. Deploying the unit, authorizing the operator and test window, granting RDS privileges, executing cloud tests and assigning cleanup ownership remain separate gates.
- 2026-12-03: The user approved the absolute operator deadline correction, local verification and a conditional push of the reviewed changes to `rio/development`. The cloud gates remain pending.
