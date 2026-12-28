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
| Private Sydney release staging, private unit preparation and temporary RDS role preparation | Private EC2 preparation and sudo execution approved. User entered credentials manually | Root-owned release, service identity, protected files and private unit verified. Credential metadata verified and two fictional fixtures staged. Test-only RDS grants and disabled login reported by user |
| Private Sydney unit startup and cloud tests, operator access, test window, RDS login activation and cleanup ownership | Approved for 2026-12-03 08:00–08:30 UTC only, with scoped teardown | Completed — Awaiting Review. Authenticated persistence, validation and duplicate checks passed. Scoped data and access teardown verified |
| Other RDS grant changes and migrations, IAM policy changes and public backend deployment | Pending Approval (locked) | No additional cloud changes |
| Private S3 photo upload, server-side image validation and weekly allowance for the development demonstration | Approved for Implementation | Implemented — Awaiting Review. Local tests passed. Cloud release, synthetic round, temporary grants and test window are separately gated |
| Sydney private photo cloud test preparation | Approved for preparation and staged EC2 validation | The isolated release, bucket-owner checks, EC2 S3 probe and DBA read-only preflight passed. Restricted operator access was verified in the confirmed window |
| Sydney private photo cloud test, temporary DBA activation and scoped teardown | Approved for 2026-12-03 09:00–09:30 UTC only, with owner-led DBA activation and scoped cleanup | Window closed early after the activation cutoff passed. EC2 teardown verified. Final DBA state and a fresh test window required |
| Fresh Sydney private photo cloud test and scoped teardown | Approved for 2026-12-03 10:10–10:40 UTC only, including restricted SSH, DBA activation and scoped S3/RDS cleanup | Implemented — Awaiting Review. Two entries and four images verified. Weekly limit, recovery and scoped teardown passed. Website integration stays gated |
| Controlled website registration form integration | Approved for local implementation and local testing only | Accepted by user on 2026-12-03 |
| Controlled website form private AWS cloud demonstration | Approved for 2026-12-03 11:55–12:55 UTC (17:25–18:25 IST) flexible demo window | Completed & verified by user on 2026-12-03: manual website submission, pgAdmin RDS verification, S3 console photo verification, and `DBA_CLEANUP_SUCCESS` passed. Temporary access/credentials removed, port 4000 unchanged, public submissions disabled |
| Protected demo mode (flexible fictional participant details) | Approved for implementation, local testing, and 11:55–12:55 UTC demonstration | Verified end-to-end in cloud demonstration (`+12025550100–+12025550199` only); isolated release remains inactive on EC2 for future separately approved supervisor demos |
| Participant preview page and admin dashboard | Deferred by user | Outside the current demonstration scope |
| Further AWS provisioning and Mumbai cutover | Pending Approval (locked) | Not started |
| Local participant registration and existing form integration | Approved for Implementation | Accepted, manual end-to-end review passed |
| Local registration confirmation correction | Approved for Implementation | Implemented — Awaiting Review |
| Public registration, returning verification, OTP and competition submissions | Pending Approval (locked) | Not started |
| Phase 05 standalone admin UI preview | Approved for Implementation on 2026-12-04 | Implemented — Awaiting Review. Uses fictional data and local state |
| Phase 05 local admin authentication and protected integration, Stages A–D | Approved for Implementation on 2026-12-04 | Implemented — Awaiting Review. Separate admin API, read-only competition data, and local S3 signing verification |
| Phase 05 private Sydney admin demonstration, Stage E | Approved on 2026-12-04 for 06:32:07–07:32:07 UTC | Verified active private registration and admin paths, TLS read-only reader and anonymous 401 responses. Manual upload and inspection pending. Exact-ID cleanup of the new run requires the user's confirmation |
| Public image validation and judging workflows | Pending Approval (locked) | Outside the private demonstration scope |
| AI feasibility and integration | Pending Approval (locked) | Not started |
| Weekly ranking | Pending Approval (locked) | Not started |
| Winner management | Pending Approval (locked) | Not started |
| Certificates and notifications | Pending Approval (locked) | Not started |
| Production testing/deployment | Pending Approval (locked) | Not started |
| Registration photo limit to 50 MB per photo | Approved by user 2026-12-19 for frontend/backend implementation, local checks, and push to `origin/development` | Implemented — Awaiting Review. Hosted gateway changes and deployment are not included |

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
- 2026-12-03: The user authorized continuing preparation through the existing EC2 SSH access and required a stop for credentials or elevated permissions. Operator access, the UTC window, database login activation and cleanup ownership still require explicit approval before testing.
- 2026-12-03: The user authorized preparation of the private symlink, service account, protected configuration and systemd unit, subject to EC2 terminal confirmation. Service startup, SSH access changes and RDS login activation remain locked.
- 2026-12-03: The user confirmed execution of the private EC2 preparation. The staged unit passed validation and was left stopped. The registration, photo storage and private preview demonstration is the next priority. No approval for cloud testing, S3 integration or preview implementation was granted.
- 2026-12-03: The user reported credential entry and token-format validation complete and authorized fixture preparation. Restricted operator identity and SSH source, the UTC window, login activation and cleanup ownership require confirmation before running the cloud test.
- 2026-12-03: The user identified themselves as the test operator and proposed performing the DBA work through the existing TLS-verified `rio_admin` path if authorized. Restricted operator preparation is authorized. Source and key enrollment, the proposed UTC window, temporary login activation and DBA cleanup authorization remain pending confirmation.
- 2026-12-03: The user authorized local dedicated operator key preparation and confirmed they will perform DBA verification and scoped cleanup within their `rio_admin` access. A fresh UTC window follows preflight. The demonstration scope now prioritizes private S3 photo uploads and website form integration, with no participant preview page or admin dashboard.
- 2026-12-03: The user reported successful TLS-verified RDS preflight with zero fixture collisions and the temporary login disabled. The user authorized invalidating and replacing the exposed private operator token. Restricted operator activation and the fresh UTC window remain pending confirmation.
- 2026-12-03: The user approved EC2 token generation and memory-only delivery through the existing authorized SSH connection. Both were verified. Restricted operator access, test window and temporary RDS login activation remain pending.
- 2026-12-03: The user confirmed restricted operator access and temporary RDS login activation for 07:15–07:45 UTC only. A fresh collision check is required before testing, and the DBA performs verification and scoped cleanup within authorized access.
- 2026-12-03: The owner completed the restricted tunnel and unauthorized request test. Verified prior-window teardown and an empty, disabled RDS test state. The proposed 08:00–08:30 UTC window was staged without enabling SSH access or the test login.
- 2026-12-03: The user confirmed the 08:00–08:30 UTC window, temporary operator and RDS access, authenticated testing, verification and cleanup. Only the isolated service environment may be enabled.
- 2026-12-03: Private registration and teardown passed under the approved window. The temporary role and SSH access have been removed. The S3 and form integration remain unapproved for implementation.
- 2026-12-03: The user approved private S3 photo upload implementation, server-side validation, RDS image metadata and two submissions per participant per week for the development demonstration. Website integration is subject to its existing gate. Public submissions and unrelated workflows remain disabled.
- 2026-12-03: The user requested Sydney S3 cloud testing and preparation of the release, synthetic round, temporary role and test window. The IAM owner was asked to add only `s3:GetBucketVersioning` on the existing Sydney development bucket. The staged release passed checks. Test activation awaits the owner and DBA checks and confirmation of the exact UTC window and cleanup ownership.
- 2026-12-03: The user confirmed the scoped versioning policy and private bucket settings, approved 09:00–09:30 UTC for the private photo test, and took responsibility for DBA activation and scoped cleanup. This approval covers only the isolated Sydney photo test. Website integration and public submissions remain pending separate approval.
- 2026-12-03: The user approved 10:10–10:40 UTC after the new DBA preflight and temporary credential preparation. This covers source-restricted SSH, temporary photo role activation, synthetic photo testing, RDS verification and scoped cleanup. Website integration remains separately gated.
- 2026-12-03: The user authorized controlled local website integration implementation and local testing only. Cloud testing, temporary access activation and public deployment remain pending separate approval.
- 2026-12-03: The user accepted the controlled local website integration and authorized preparation (without cloud activation) for the private end-to-end AWS cloud demonstration. Cloud activation, temporary RDS role/round setup, restricted SSH tunnel and scoped cleanup remain pending explicit approval.
- 2026-12-03: The user approved the 2026-12-03 11:15–12:15 UTC (16:45–17:45 IST) private cloud demonstration window, temporary RDS role and synthetic round setup, restricted SSH access, private service activation, local website adapter startup, manual form submission, pgAdmin and S3 console inspection, and scoped cleanup before the deadline.
- 2026-12-03: The user requested a protected demo mode allowing flexible fictional participant details for the supervisor demonstration and required an implementation plan review before modifying the active cloud test service.
- 2026-12-03: The user approved closing the 11:15–12:15 UTC window and implementing and locally testing the protected flexible demo mode (`+12025550100–+12025550199` only). Fresh cloud activation (`11:55–12:55 UTC` / `17:25–18:25 IST`) remains pending explicit approval.
- 2026-12-03: The user approved the 2026-12-03 11:55–12:55 UTC (17:25–18:25 IST) flexible demo window, read-only cleanup preflight, temporary RDS role/round creation, restricted SSH tunnel, isolated EC2 activation, local adapter startup, manual demonstration, and pgAdmin/S3 verification.
- 2026-12-03: The user verified the end-to-end flexible website demonstration in pgAdmin and the AWS S3 console and confirmed `DBA_CLEANUP_SUCCESS`. Temporary access and credentials were removed, default public static export was restored with submissions disabled, and the user authorized final security review, documentation update, commit, and push to `rio/development`.
- 2026-12-03: The user authorized activating the reusable supervisor demonstration environment for the `2026-12-03 12:30–13:30 UTC` (`18:00–19:00 IST`) window without new code changes.
- 2026-12-04: The user requested cleaning up stale local processes and expired demo resources and creating permanent reusable `scripts/start-demo.ps1` and `scripts/stop-demo.ps1` scripts for independent supervisor demonstrations. Local cleanup, public static build restoration, script validation, EC2 idempotent close verification, and port `4000` health verification completed; remaining RDS/S3 cleanup (`.\scripts\stop-demo.ps1`) and fresh window launch (`.\scripts\start-demo.ps1`) await the user's masked `rio_admin` prompt.
- 2026-12-04: The user authorized the Phase 05 standalone frontend preview on `feature/admin-panel`. The approval covers sample login, dashboard, participant details, gallery and review, rankings, winner drafts, rounds and settings. Authentication, public changes, backend integration, live judging and publication remain gated.


## 2026-12-04 — Members flow and manual demonstration

The user authorized the updated private registration and admin members workflows, local verification and read-only inspection of existing Sydney infrastructure. The new registration and admin members implementation is **Implemented — Awaiting Review** after local checks. The old Stage E 60-minute approval expired. Releasing the manual profile live, activating renewed credentials and forwarding access, and opening supervisor ingress require confirmed access details and owner authorization. No public exposure change, purchase, commit or push was authorized. Do not delete previously submitted data without separate approval.


## 2026-12-04 — Laptop-only Sydney verification approved

The user approved restoration of the existing private Sydney development environment, fresh admin credential setup, localhost registration and admin demonstration against the existing RDS and private S3 resources, and synthetic live verification of the two-entry flow. The isolated services use manual stop. Shareable HTTPS ingress was withdrawn. Public exposure, new resources, unrelated functionality, deletion of existing records, commits and pushes remain outside scope.


## 2026-12-04 — Private registration correction approved

The user approved consented Indian test numbers, default +91, full form on open, automatic lookup and the existing returning-code flow. Approval covers a registration-only refresh of the existing Sydney private backend and laptop adapter. The admin, public production submission, resources, and unrelated functionality remain outside the correction.


## 2026-12-05 — Submit Entry click validation approved

The user approved click-time field validation, request-only button disabling, an isolated frontend rebuild and a restart of the existing localhost website adapter. Returning authorization and backend rules remain in force.


## 2026-12-05 — Admin Vercel preparation and GitHub delivery

The user approved production-readiness code/configuration templates, tests, documentation and safe pushes to `rio/feature/admin-panel` and `rio/development`. They will deploy Vercel manually. External gateway, DNS, certificates, security group changes, permanent AWS credentials and privilege activation, live cutover and any costs remain pending separate approval. Public registration, main, judging and scoring remain outside scope.

## 2026-12-05 — Always-available client demo preparation approved

The user approved the demo credential replacement workflow, local implementation and validation, documentation, and verified GitHub delivery to the feature and development branches. This approval supersedes the laptop-only availability requirement for the client demo. AWS DNS, gateway, TLS, ingress, costs, any new IAM/DB permissions and live cutover are pending separate approval. The user owns manual Vercel deployment. Public competition registration and unrelated phases remain pending approval.

## 2026-12-05 — Standalone admin implementation approved

The user authorized restoring a secure fictional-data admin demo, local production-build verification, and delivery to `rio/feature/admin-panel` and `rio/development`. The user will deploy the admin project manually. No registration deployment, AWS changes, purchases, domains or main-branch changes were authorized.

## 2026-12-05 — Standalone fixture correction approved

Approval covers standalone data, targeted tests and delivery to `rio/feature/admin-panel` and `rio/development`. Keep the existing competition start date, UI, authentication and AWS integration.

## 2026-12-05 — EC2 IP gateway approved

The user confirmed both existing Vercel apps are under Invictus Global Tech Pro and approved ingress TCP 80 and 443, free Nginx/Certbot configuration and integration preparation on the existing public IP. No new AWS resource, paid service, Free Plan upgrade, Elastic IP, domain or agent-initiated Vercel deployment is authorized. The public competition registration and downstream features remain gated.

## 2026-12-05 — Phase 1 registration ID correction authorized

The user authorized the sequential ID correction, non-destructive migration preparation, disposable database validation and delivery to `rio/feature/admin-panel` and `rio/development`. Target database migration and live rollout remain separate. Multi-judge management, role permissions, scoring, selecting winners, rankings and AI remain pending approval.

## 2026-12-05 — Registration and independent judging workflow

The user authorized implementation and verification of the short submission IDs, restricted live integration, separate admin and judge roles, judge account management, independent scoring and weekly average and highest-entry reporting. Existing live database migration and DBA access gates still apply. The user confirmed ingress had been saved and will configure and deploy Vercel manually. Public registration, final winners, result publication, AI, certificates, notification features and purchases remain outside scope.


## 2026-12-07 -- Client judge form and score-scale changes

The user approved independent password visibility controls, ten-point score entry and display, local verification, and delivery to feature/admin-panel. Status is **Implemented — Awaiting Review**. Hosted backend deployment and database changes are outside this release.


## 2026-12-07 -- Weighted score precision and tie review

The user requested raw ten-point weighted criteria and documentation of proposed tie-breaking. The required change to the integer totals has been reported before implementation. No database change or hosted migration is authorized by this entry. The tie-breaking policy and winner workflow remain **Pending Approval**.


## 2026-12-07 -- Weighted judging correction approved for local implementation

The user approved the scoped precision migration, exact weighted calculations, local migration and verification. Status is **Implemented — Awaiting Review**. Hosted RDS migration, hosted backend rollout, Vercel Production changes, and winner selection remain pending separate approval.


## 2026-12-07 -- Participant ordering and local administrator preparation

The user authorized the column order change, secure local preparation of the Rio Hospital candidate, and a local commit. Status is **Implemented — Awaiting Review**. Push, hosted migration or deployment, and replacement of the current administrator require separate approval.


## 2026-12-07 -- Local ranking, winner and certificate implementation

The user approved the local ranking, winner approval and publication workflow, on-site updates and private PDF implementation. Status is **Implemented — Awaiting Review locally**. Before hosted deployment, verify SSH access, the recovery point and approved migration window. Public registration, production winner publication, and final competition policy remain gated. No automated external messaging or paid service is authorized.


## 2026-12-07 — Final pre-deployment refinements

The user approved local implementation and a local feature branch commit. Hosted writes, public registration activation, live publication and Git push remain outside the current authorization. Vercel automatic deployment settings stay in place.

## 2026-12-11 — Client handover corrections

The user approved final corrections, isolated demo deployment after successful verification and necessary non-destructive demo changes. The cutover remains gated on a fresh RDS recovery point and protected baseline. Official scheduling, activation, destructive cleanup and any IAM expansion remain separately gated. Preserve the current service boundary and official registration lock.

## 2026-12-12 — Official preparation and exact demo cleanup approved

The operator explicitly approved the guarded official cutover, scoped migration and three runtime roles, retention of both Administrators and verifier-only transfer of the existing Judge if needed. The exact cleanup approval covers competition UUIDs `10fb71a6-591c-40ea-9ccc-1d33d98a8231` and `52872577-52c5-40f7-a50e-713f221dad20`, and the legacy round IDs `ac95911b-e341-4ffb-83a0-39ed5c6b0195`, `ef6b71e2-df4d-41fa-9e09-357646a8b863` and `79c3f00f-98c4-49df-9c54-a8ec06fc0a13` in `rio_kolam_client_demo` only. RDS Available and a December 12, 10:07 IST restorable point were reported. Apply the freshness check immediately before changes. Launch approval and official dates remain separate.

## 2026-12-12 — Admin records and usability corrections

The operator approved the scoped Admin redesign, its non-destructive Sydney deployment and the existing GitHub/Vercel workflow. Official competition creation, activation and changes to schedules, scores or cleanup scope were outside this release.

## 2026-12-12 — Public hero and closed registration form

The user approved removal of the Tamil hero subtitle, closed-state form visibility and the existing GitHub/Vercel rollout. Official scheduling and activation remain outside this change.

## 2026-12-12 — Official contact and draft saves

The operator approved the official contact and draft-save fixes and deployment. Official draft mutations were tested only in isolated PostgreSQL. Creating or activating an official competition remains a manual Admin action.

## 2026-12-12 — Sponsor, prize and contact presentation

The user approved the three public UI refinements and the existing GitHub and Vercel rollout. Admin, Judge, schedule, database and AWS changes were outside this scope.

## 2026-12-12 — Shortlist confirmation and Rankings

The user approved the shortlist publication correction, Rankings UI and existing AWS and Vercel deployment workflow. The user will retry official publication. Isolated test mutations do not authorize hosted score, selection, schedule or result changes.

## 2026-12-12 — Recovery and final UI corrections

The user approved the five public and Admin correction groups and the existing guarded Sydney and Vercel rollout. Existing registrations, images, scores, published results, codes, accounts and schedules are excluded from hosted test writes or cleanup.

## 2026-12-12 — Admin winner contacts and layout

The user approved these Admin UI and winner-contact improvements and the guarded Admin API and Vercel rollout. Official data creation, activation, schedule changes and cleanup are outside this task.

## 2026-12-12 - Public landing page registration and Tamil copy

The client feedback attachment authorizes the targeted landing-page implementation and push to rio/feature/admin-panel. Scope is public frontend only. Implemented - Awaiting Review. Client review is requested for the Tamil consent and prize eligibility wording.

## 2026-12-12 - Bilingual public landing page refinement

The user approved the public bilingual UI refinement and the push to rio/feature/admin-panel. Implemented - Awaiting Review. Hosted data, configuration, APIs and staff interfaces are outside the scope.

## 2026-12-12 - Compact bilingual registration controls

The user approved this public frontend refinement and push to rio/feature/admin-panel. Competition data, workflows and hosted configuration were outside scope.

## 2026-12-12 - Bilingual public judging criteria

The user approved public judging copy, verification of the two registration refinements, and push to rio/feature/admin-panel. Scoring rules and hosted infrastructure are outside scope.

## 2026-12-12 - Compact public registration form

The user approved compacting the public registration UI and pushing to rio/feature/admin-panel. Registration rules, data and backend behavior were outside scope.

## 2026-12-14 - Client revision phase 1 public landing page

The user authorized a Phase 1 local checkpoint only. Do not push or deploy daily-entry copy, exclusive final round or four-way scoring until the approved, compatible backend and staff workflows are ready. No hosted updates or data changes were made.

## 2026-12-14 - Phase 2 revised competition workflow

The client approved the revised daily policy, exclusive final workflow, four equal-weight criteria and 10 MB per-photo preparation for local implementation and a local checkpoint. Hosted migration, AWS changes, Git push and deployments remain pending separate approval. No competition was created or activated on the hosted system.

## 2026-12-14 - Phase 3 final verification and coordinated release

The user approved the confirmed schedule preset, focused security/regression verification and a coordinated Sydney and Vercel production release, conditional on all deployment gates. Scope includes only the reviewed additive migration and necessary scoped PostgreSQL grants. AWS IAM, billing, infrastructure sizing, DNS, destructive testing, official activation and participant-data cleanup are excluded. Production release paused before any hosted mutation because the existing authorized SSH path is unreachable.

## 2026-12-14 - Final-round allowance and sponsor marquee

The user approved the focused final-round policy, sponsor animation, shortlist usability, synthetic workflow verification and both frontend deployments. Official activation and production test writes remain outside scope.

## 2026-12-14 — Participant Updates and certificate hotfix
User authorized scoped testing and deployment, subject to the existing recovery and protected-data gates. Implementation is awaiting review. Official activation, data deletion, infrastructure/DNS changes and demo teardown are excluded.

## 2026-12-14 — Season 2 prizes and sharing
User approved the prize preset, public prize cards, supplied social image and Vercel rollout. Existing databases, published results, official activation and infrastructure are outside the approved scope.

## 2026-12-14 — Associate Partners heading

User approved the public heading copy change and its GitHub/Vercel release.

## 2026-12-14 — Production performance and controlled demo

User approved scope-limited performance testing and deployment subject to RDS recovery and protected-data validation. Fictional hosted data were authorized only if the test competition can stay isolated from public visitors. That gate did not pass. No external tunnel, hosted demo activation or cleanup is authorized under the existing public-profile limitations.

## 2026-12-14 — Concurrent photo submissions and production test preflight

User approved the application-level queue and guarded rollout. The new production test may be briefly visible only if the preflight demonstrates timely restoration without deletion or authorization bypass and uses safe fixture contacts. Cleanup and AWS changes remain unapproved.

## 2026-12-14 — Instagram and safe competition deactivation

The user approved the dedicated Instagram panel, non-destructive deactivation, guarded rollout and a temporarily visible production test after safe deactivation is deployed. Activation requires approved test contacts and photos, a fresh recovery gate and a verified restoration procedure. Cleanup is excluded.

December 17. Approved for implementation by the user through the attached Season 2 brief. Scope is removal of personal Instagram URL collection and dependent Admin and selection behavior, with production deployment authorized subject to the existing RDS and live-service gates. Implemented — Awaiting Review. No migration, grant, destructive action or competition configuration change is in scope.

## 2026-12-18 — Competition start and winner announcement date update

The user authorized updating the competition start date to December 19, 2026 (with period December 19, 2026 to January 16, 2027) and the final winner announcement date from January 17, 2027 to January 18, 2027 on `feature/admin-panel`. Implemented — Awaiting Review locally (`frontend/app/content.ts`, `admin/lib/rio-event-schedule.ts`, and `backend/test/competition-ownership.test.mjs`). Hosted database, AWS resources, and deployments are outside this local change.

## 2026-12-19 — Railway backend deployment preparation

The user authorized preparing `backend/src/` on `development` for Railway deployment (`server.ts`, `admin-server.ts`, and `private-registration-server.ts`) without changing production database records, running migrations, modifying EC2, weakening TLS/S3 security, or pushing/deploying. Implemented — Awaiting Review locally. Push, Railway deployment, AWS security group / IAM changes, and Vercel upstream updates remain pending review and approval.

## 2026-12-28 — Participant Updates diagnostics (Task 1)

Task 1 was approved for local implementation, reviewed and Accepted by the user, who authorized a local commit on `fix/participant-updates-diagnostics`. Push, deployment, migration and production changes remain locked.

## 2026-12-28 — Shortlist publication reasons (Task 2)

The user accepted Task 1 and approved Task 2 for local implementation. Task 2 was reviewed and Accepted, with a local commit authorized. Push, deployment, migration and production changes remain locked.

## 2026-12-28 — Dropped photo uploads (Task 4)

The user accepted Task 2, authorized its local commit and a separate test-only commit, and approved Task 4 and a written release plan for local work. Task 4 was reviewed and Accepted, with local commits and a local release branch authorized. The release plan is Pending Approval. Push, deployment, migration and production changes remain locked. Task 3 stays locked until this release is live and checked.

## 2026-12-28 — Publish with reviewed unscored entries

Approved for local implementation on top of the release branches. Implemented — Awaiting Review. Push, deployment, migration and production changes remain locked. Task 3 stays locked until the release is live and checked.

## 2026-12-28 — Release approval and next work

- Unscored shortlists: Accepted by the user for the Tasks 1, 2 and 4 release. Not pushed.
- `rio-registration` connection limit: Implemented — Awaiting Review.
- Task 3 (archive participants): Approved for Implementation, local only, on a separate branch for the next release. Push, deployment and production migration remain locked. Permanent delete stays disabled.

## 2026-12-28 — Connection fix and Task 3 approval

- `rio-registration` connection fix: approved for tonight's release branch. Implemented — Awaiting Review. The push waits for the user's "go".
- Task 3 (archive participants): Accepted as built, for the next release only. Push, RDS snapshot, migration, grants and archiving RIO420 remain locked.
