# Proposed API contracts

> Planning reference only. Future requirements and technical designs are not implementation approval. See [[20-Approval-Gates]]. Only landing page UI is currently authorized.

All routes under /api/v1; JSON unless file upload. Validate server-side. Standard error {code,message}; no private data in errors. Authenticated routes verify token and role.
| Method / route | Purpose |
|---|---|
| GET /competition | Public rules, active round |
| POST /verification/start | Rate-limited OTP request |
| POST /verification/confirm | Verify OTP, establish scoped session |
| POST /participants | Verified first-time registration |
| GET /me/allowance | Verified participant, current slots |
| POST /submissions/reserve | Reserve slot and signed upload targets |
| POST /submissions/:id/finalize | Verify objects, validate, save and confirm |
| GET /admin/submissions?round=&status=&cursor= | Protected paginated gallery |
| GET /admin/submissions/:id | Protected details and signed image URLs |
| GET /admin/rounds/:id/rankings | Ranked list and run progress |
| POST /admin/submissions/:id/reviews | Judge score/comments |
| POST /admin/rounds/:id/winners | Draft selection |
| POST /admin/rounds/:id/publish | Authorized approval and durable outbox |
| GET /results?round= | Public approved winners only |
| GET /certificates/download?token= | Scoped secure download |
| POST /admin/jobs/:id/retry | Authorized retry |

[[phases/Phase-03-Database-Storage|Phase 03]] owns database schema design, relationships, and private cloud storage setup. [[phases/Phase-04-Registration-Backend|Phase 04]] owns finalizing the registration API request and response schemas, implementing the registration backend, and integrating it with the landing page, database, storage, and OTP service. Each phase requires separate approval.

Use idempotency keys for finalize/publish and rate limits for verification. Never accept client-supplied score/role/round as authoritative.
