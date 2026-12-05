# Phase 08 — Weekly Ranking
Authorization: LOCKED — not approved for implementation. Delivery: not started. Read docs/20-Approval-Gates.md and obtain explicit user permission before any work.
## Read first
AGENTS.md and relevant docs: 09-Competition-Rules, 11-Automation-Workflow.
## Implementation
Implement durable BullMQ jobs, scheduler, weekly run, score persistence and top 10 recommendation after complete run.
## Restrictions
No cross-week ranking or automatic winners; no invented tie policy.
## Acceptance and testing
Round boundaries, retries, completeness, independent next round and ranking verified.
## Handoff
Report changed files, commands and actual test results, unresolved decisions and manual setup. Update progress; stop before next phase.

## 2026-12-05 — Future average and highest-entry selection

The meeting requested that each entry aggregate its individual judge scores using their average and that the highest-scoring entry be selected. Required score completeness, rounding, ties and publication approval must be confirmed in a later phase. This requirement does not authorize ranking, winner or AI implementation.
