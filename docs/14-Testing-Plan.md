# Testing plan

> See [[20-Approval-Gates]] for approved scope and current status.

Unit: minimum age boundary 17/18; upper-bound tests only if the proposed cap is approved; field validation; round boundary; image invalid/oversized/blurred; scoring range; ranking tie policy.
Integration: first and repeat verified submission; two allowed, third blocked; concurrent requests cannot exceed two; next round independent; upload failure no false success; retries no duplicate entries; admin auth and role denial; private URL expiry; week gallery filter; AI failure and retry; complete run ranking; winner override outside shortlist; publication idempotency; PDF correct name/template (including Tamil); notification failure retry without duplicates.
Security: unauthorized object/participant access, OTP abuse, malicious file, secrets, public PII. Load test agreed peak concurrent uploads, gallery pagination and weekly worker throughput. POC metrics in [[10-AI-Integration]]. Test backup restore, staging end-to-end, mobile browsers. Record actual evidence, not assumed pass.

## Phase 02 and permanent quality checks
Run lint, TypeScript, and a production build. In a browser, verify desktop, tablet, and mobile layout, hero artwork and closing form placement, keyboard and focus behavior, navigation, labels, contrast, validation, local selection/preview/removal/replacement, repeat entry, FAQ, winner tabs and empty states, placeholders, missing assets, broken links, and overflow. Verify that data and photos stay local and submission cannot take place. Check licensed images and verified brand values. Log the actual commands, results and any checks unavailable. Apply the relevant code quality, accessibility, and scope checks to each later approved phase.

Phase 03 checks installation, TypeScript, build, health, readiness without credentials, Prisma validation and generation, ignore rules, and frontend file integrity. Verify live connectivity only after secure role setup. Review migration SQL before applying it.

After the initial local migration, compare the PostgreSQL catalog against Prisma and SQL inside a read-only transaction. Verify valid indexes and constraints, explicit runtime permissions, and HTTP liveness and readiness. Check the ledger under its owner without granting the runtime access. For AWS staging, verify certificate and hostname checks, role separation, denial of public/unauthorized S3 reads, and recovery from backups before production approval.

Phase 04 local participant checks cover the saved row, optional email, eligibility and consent, duplicate races, malformed requests, backend and database outage, browser loading and mobile layout, and disabled production submission. See [[21-Development-Log]] for evidence.

## Phase 04 manual test result

| Date | Test | Verified outcome | Result |
|---|---|---|---|
| 2026-12-02 | Manual end-to-end first-time registration from the local frontend | The user confirmed successful submission and verified the saved row in PostgreSQL's `public.participants` table using pgAdmin. | Passed |
| 2026-12-02 | Registration success confirmation correction | Real HTTP 201 responses at 1440 and 390 px showed the exact returned ID in the focused confirmation. PostgreSQL contained the two corresponding synthetic rows. At 320 px the ID wrapped without overflow. A repeated submit event produced one POST. After reload, retrying the same number returned 409 and showed no success panel. Production frontend and backend remained disabled. | Passed |

## Sydney infrastructure verification

The user reported EC2 health 3/3 and SSH success, private RDS login from EC2 with certificate and hostname verification, and role-based STS plus S3 upload, read and delete with test cleanup. Integration checks remain pending for the RDS application roles and migration, both Prisma TLS paths, service health and readiness, HTTPS, SDK credential resolution, and the isolated registration test. See [[15-Deployment-Plan]].

## Local registration configuration regression

Run `npm.cmd test` from `backend`. The tests inspect the installed PostgreSQL driver's resolved parameters without opening a connection. They cover valid local addresses and ports, encoded credentials, URL target and session overrides, conflicting environment defaults, and explicit rejection of alternate routing and replication variables. See [[21-Development-Log]] for pre-commit checks.
