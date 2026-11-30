# Phase 04 — Registration Backend
Authorization: LOCKED — not approved for implementation. Delivery: not started. Read docs/20-Approval-Gates.md and obtain explicit user permission before any work.
## Read first
AGENTS.md and relevant docs: 06-User-Workflow, 08-API-Specification, 09-Competition-Rules.
## Implementation
Finalize the registration API request and response schemas in [[08-API-Specification]]. Implement the OTP adapter, registration, repeat verification, transactional slot allocation, upload and finalization, and confirmation. Integrate the registration backend with the landing page, OTP service, and the database and private cloud storage delivered under [[Phase-03-Database-Storage|Phase 03]].
## Restrictions
No participant dashboard; no bypass of verified identity or concurrent limit.
## Acceptance and testing
Age boundaries, repeat submission, concurrent third entry, failed upload and next round tested.
## Handoff
Report changed files, commands and actual test results, unresolved decisions and manual setup. Update progress; stop before next phase.
