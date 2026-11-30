# Phase 03 — Database Storage
Authorization: LOCKED — not approved for implementation. Delivery: not started. Read docs/20-Approval-Gates.md and obtain explicit user permission before any work.
## Read first
AGENTS.md and relevant docs: 05-Database-Schema, 12-Security-Requirements.
## Implementation
Design the database schema and relationships, including keys and constraints. Create Prisma migrations, configure private cloud storage buckets and a secure connection layer, and use staging credentials supplied by the owner.

[[Phase-04-Registration-Backend|Phase 04]] owns registration API request and response schema finalization, backend implementation, and integration.
## Restrictions
No destructive or production migrations; no secrets in code.
## Acceptance and testing
Migration tested in staging, constraints and private access verified.
## Handoff
Report changed files, commands and actual test results, unresolved decisions and manual setup. Update progress; stop before next phase.
