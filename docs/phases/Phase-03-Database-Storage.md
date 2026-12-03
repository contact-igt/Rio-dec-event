# Phase 03 — Database and storage

Local foundation approved. See [[20-Approval-Gates]].

The initial core migration was applied locally by the user. Plan private local filesystem storage and future private S3. Further migrations, runtime table grants, storage integration and AWS provisioning require separate authorization. [[Phase-04-Registration-Backend]] owns final registration contracts, implementation and integration.

The user reports the temporary Sydney RDS 17.12 runtime and migration roles, TLS and initial migration verified. The four application tables were empty at migration verification. On 2026-12-03, the user verified the runtime retains CONNECT and schema USAGE and is denied application table CRUD, schema CREATE and migration ledger access. The EC2 loopback service passed readiness against RDS with these reduced privileges. The S3 test-object operations were verified previously with the EC2 role. S3 application integration and any further migration or grant change require separate approval. See [[15-Deployment-Plan]].

## Local PostgreSQL handoff

The user reports PostgreSQL 17, pgAdmin 4 and `rio_kolam` at `localhost:5432` already exist. In pgAdmin, connect with your existing local administrator credentials. Under the server's **Login/Group Roles**, create `rio_runtime` and `rio_migrator` using **Create → Login/Group Role**. Enable **Can login?**, set a different local password for each, and leave elevated attributes such as superuser, create database, and create role disabled.

Open the Query Tool on `rio_kolam` as its owner and grant connection and schema permissions:

```sql
GRANT CONNECT ON DATABASE rio_kolam TO rio_runtime, rio_migrator;
GRANT USAGE ON SCHEMA public TO rio_runtime;
GRANT USAGE, CREATE ON SCHEMA public TO rio_migrator;
```

In PowerShell from `backend`, run `Copy-Item .env.example .env` if `.env` does not exist. Open the ignored file locally and set `DATABASE_URL` using `rio_runtime` and its URL-encoded password. Keep the migration credential separate. Restart the backend and check `Invoke-RestMethod http://127.0.0.1:4000/api/ready`. A 200 confirms a Prisma round trip, independent of whether the schema has been applied.

### Verified local setup

Prisma readiness returned HTTP 200 from the compiled backend. Read-only catalog queries verified PostgreSQL 17.12 and `rio_runtime` on `rio_kolam`. All four application tables and `_prisma_migrations` are present and owned by `rio_migrator`. The runtime role has CONNECT and public USAGE, without CREATE or any effective table or column grant. The migration role has CONNECT and public USAGE/CREATE and the owner rights on those tables. Neither role has superuser, database/role creation, replication, bypass-RLS or role memberships. The user confirmed the migrator login and migration status in pgAdmin.

### Historical instructions for the initial migration

The user completed this procedure. The original preflight counts applied to the empty database before initial deployment.

1. Connect to `localhost:5432` in pgAdmin as `rio_migrator`, using its own password. Open Query Tool in `rio_kolam` and run the read-only preflight below. Expect the correct database and role, schema `public`, and all three privilege checks to return true. Both object counts must still be zero for this initial migration. If preflight differs, stop and review the difference.

   ```sql
   SELECT current_database(), current_user, current_schema(),
          has_database_privilege(current_database(), 'CONNECT') AS can_connect,
          has_schema_privilege('public', 'USAGE') AS can_use_public,
          has_schema_privilege('public', 'CREATE') AS can_create_in_public;
   SELECT count(*) FROM pg_catalog.pg_class WHERE relnamespace = 'public'::regnamespace;
   SELECT count(*) FROM pg_catalog.pg_type WHERE typnamespace = 'public'::regnamespace;
   ```

2. From a fresh PowerShell in `E:\RIOproject\backend`, verify the only pending draft is `20261202000000_initial_core`. Keep `DATABASE_URL` in the ignored `.env` for the runtime role. Use the masked prompt to enter the migration password locally. This sets the URL for the current PowerShell and child processes and clears it after the commands. Avoid printing the URL or putting it in command history.

   ```powershell
   $rioMigrationSecret = Read-Host 'Password for local rio_migrator' -AsSecureString
   try {
     $env:MIGRATION_DATABASE_URL = 'postgresql://rio_migrator:' +
       [Uri]::EscapeDataString([Net.NetworkCredential]::new('', $rioMigrationSecret).Password) +
       '@localhost:5432/rio_kolam?schema=public'
     npm.cmd run db:migrate
     if ($LASTEXITCODE -ne 0) { throw 'Migration command failed. Stop and inspect the ledger.' }
     npm.cmd exec -- prisma migrate status
     if ($LASTEXITCODE -ne 0) { throw 'Migration status needs review.' }
   } finally {
     Remove-Item Env:MIGRATION_DATABASE_URL -ErrorAction SilentlyContinue
     $rioMigrationSecret.Dispose()
     Remove-Variable rioMigrationSecret
   }
   ```

3. Confirm the actual outcome with read-only checks as `rio_migrator`. Expect one finished, non-rolled-back ledger row for the initial migration and all four expected tables.

   ```sql
   SELECT migration_name, finished_at, rolled_back_at
   FROM public._prisma_migrations
   WHERE migration_name = '20261202000000_initial_core';
   SELECT tablename FROM pg_catalog.pg_tables
   WHERE schemaname = 'public'
     AND tablename IN ('participants', 'rounds', 'submissions', 'submission_images')
   ORDER BY tablename;
   ```

`npm.cmd run db:migrate` invokes `prisma migrate deploy`, which uses `MIGRATION_DATABASE_URL` from `prisma.config.ts`. On the existing database and schema, `CONNECT` and `public` `USAGE, CREATE` allow the migration role to create and own the tables, types, indexes and ledger. There is no shadow database step. Later runtime table privileges require their own review.

### Owner-only ledger verification in pgAdmin

The runtime cannot read ledger rows by design. Connect to `rio_kolam` as `rio_migrator` through pgAdmin using your existing local credentials, then run:

```sql
BEGIN READ ONLY;
SELECT migration_name, finished_at, rolled_back_at, applied_steps_count, checksum
FROM public._prisma_migrations
WHERE migration_name = '20261202000000_initial_core';
ROLLBACK;
```

Expect one row with `finished_at` set, `rolled_back_at` null and a positive step count. If checking the checksum, compare it against the migration file used at application time, including its line endings. Keep the runtime role separate from this check.

### Proposed Phase 04 runtime privileges

For the current once-only registration, round lookup, reservation recycling and finalization plan, review these table-level grants before authorizing them:

| Table | Proposed permissions | Purpose |
|---|---|---|
| `public.participants` | SELECT, INSERT | Look up a verified participant and create the first registration |
| `public.rounds` | SELECT | Read active round and deadlines |
| `public.submissions` | SELECT, INSERT, UPDATE | Check allowance, reserve a slot, reclaim an expired reservation and finalize |
| `public.submission_images` | SELECT, INSERT | Verify photo metadata and record both types at finalization |
| `public._prisma_migrations` | None | Migration owner only |

This plan keeps photograph metadata inserts in the finalization transaction. If approved Phase 04 behavior requires replacing or deleting previously recorded metadata, review its exact UPDATE or DELETE grant separately. Any future profile edits or round administration also require separately scoped grants. Use the submission row or a transaction lock for slot allocation and keep round lookup read-only. Core IDs are Prisma-generated UUIDs, so the runtime needs no sequence grants. Approve the table grants only after the Phase 04 transaction and role tests are defined.

## Scope of the schema proposal

Review [[05-Database-Schema]] alongside `backend/prisma/schema.prisma` and the draft SQL. Store UTC instants in PostgreSQL and use Asia/Kolkata for round interpretation. Store a single unique normalized international WhatsApp number. Normalize and verify it in Phase 04 before creating a participant. The review assumes that the first contact identifier is unique and that the eventual verification method will prove ownership before reuse.

For Phase 04, reserve slot 1 or 2 transactionally. Enforce the range and unique participant/round/slot at the database, and handle conflicts with bounded retry or a no-slot response. Reclaim expired reservations under a lock and require both unique photo types when finalizing in the same transaction. Design idempotent retries before enabling submissions. AI and human judging remain separate future records.

## Storage boundary

Phase 04 can depend on a private object-key interface with put, stat, read and delete operations. A local adapter should resolve keys within an ignored directory such as `backend/private-uploads/` outside all web roots. The eventual S3 adapter should use the approved AWS SDK and scoped IAM. Keep keys, types and byte sizes in PostgreSQL and serve authorized reads through the backend or short-lived presigned URLs.

The private Sydney implementation uses the existing `rounds`, `submissions` and `submission_images` schema. The pinned round defines the week. Both object keys, format and sanitized byte count are committed with a `RESERVED` submission before any S3 write. The submission becomes `SUBMITTED` only after both writes succeed. Abandoned reservations are reconciled object-first within the private namespace. Failed deletes leave the manifest available for retry. Deployment and temporary privileges are listed in [[15-Deployment-Plan]].

The December 3 private Sydney cloud run verified two finalized submissions and four matching private S3 objects, the per-round limit and expired reservation recovery using the existing schema. The separate temporary application role and all synthetic rows were removed after the run. See [[14-Testing-Plan]] for outcomes and [[21-Development-Log]] for teardown evidence.
