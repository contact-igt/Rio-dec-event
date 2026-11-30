# Deployment plan

> Planning reference only. Future requirements and technical designs are not implementation approval. See [[20-Approval-Gates]]. Only landing page UI is currently authorized.

Proposed Vercel frontend; Render/Railway API and dedicated worker; managed Redis and Supabase. Confirm company accounts, network and plan limits. Separate staging/prod DB, storage and keys. Configure domain HTTPS, CORS, env secrets, database migrations reviewed, scheduler, monitoring and spend alerts. Verify upload, login, weekly job, manual fallback, publication and notification on staging. Back up before migration, rollback strategy, smoke test and client sign-off. No production deployment without explicit approval.
