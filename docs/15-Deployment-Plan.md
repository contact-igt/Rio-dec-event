# Deployment plan

> See [[20-Approval-Gates]] for approved scope and current status.

The company Vercel landing page is deployed per the user. The temporary Sydney EC2 backend now serves private health and readiness against RDS. Public backend deployment, cloud registration testing, frontend API integration and S3 application integration require separate approval.

## Sydney setup reported verified

Sydney (`ap-southeast-2`) is supervisor-approved for temporary cloud development. Mumbai (`ap-south-1`) is the intended future region once access and approval are available. Local PostgreSQL remains the local development path. Sydney testing uses synthetic data. Plan a separate Mumbai cutover and data-residency review before any real participant data is moved or collected.

| Component | Reported configuration and checks |
|---|---|
| EC2 `rio-kolam-backend` | `t3.micro`, Ubuntu Server 24.04 LTS, 20 GiB gp3, Node.js 24.23.0, npm 11.21.3 and 2 GB swap. Instance checks 3/3 passed. SSH recovered after refreshing the security group's My IP rule. Installed 19 security updates and the latest login showed zero immediately available. PostgreSQL client 16.15, AWS CLI v2 and `rio-kolam-ec2-role` are present. Cloned `12582b3100bf66ad8976824301545927e45f2911`, installed dependencies, and passed Prisma generation, backend build and all six security regressions. |
| RDS `rio-kolam-db` | PostgreSQL 17.12 on `db.t4g.micro`, database `rio_kolam`, port 5432, 20 GiB gp2, private endpoint, one-day backup retention under the current plan. Separate runtime and migration roles both logged in over TLS. Sydney regional CA resolved P1011. Prisma rejected the connection without the configured CA and succeeded with the correct CA. OpenSSL independently verified the certificate and hostname. The initial migration is applied. Four application tables and the Prisma ledger were verified, and all four application tables were empty at migration verification. Current runtime permissions are recorded below. The migration credential was removed from the shell. |
| S3 `rio-kolam-submissions-dev-sydney` | Sydney, private, public access blocked, SSE-S3 and ACLs disabled. `rio-kolam-s3-access-policy` attached via `rio-kolam-ec2-role`. STS verified role authentication, and S3 upload, read and delete passed from EC2. Temporary objects were cleaned up. No permanent access keys were created. |

These are user-reported results. The infrastructure preparation review used local repository and documentation evidence.

## 2026-12-03 — Secure RDS application integration

**Phase 1 status:** Private health/readiness deployment completed and verified by the user on December 3, 2026. Deployed commit: `fb1b16a2bda2624a63b502a23635182336565b02`. The EC2 backend build and all 13 security regression tests passed.

- The `rio_runtime` database role retains CONNECT and schema USAGE. Application table SELECT, INSERT, UPDATE and DELETE, schema CREATE, and Prisma migration ledger access were verified denied.
- The enabled and running `rio-kolam-backend.service` uses the dedicated unprivileged `rio-kolam` user and `/usr/bin/node`. The service environment is configured. The root-managed Sydney RDS CA provides certificate trust for the hostname-verified connection. A systemd `LoadCredential` directive supplies the runtime password from a protected root-owned file with mode 0600.
- A dedicated root-owned release directory and the active release symlink are configured under `/opt/rio-kolam`. The listener is exclusively `127.0.0.1:4000`.
- `GET /api/health` returned `{"status":"ok"}`. `GET /api/ready` returned `{"status":"ready"}`, confirming application-to-RDS connectivity. `POST /api/registrations` returned HTTP 404.

### Phase 1 configuration and later work

1. **Separate configuration paths.** Add a focused runtime configuration module, wire it into `backend/src/server.ts`, and update `backend/.env.example` with inert examples. `RIO_DATABASE_MODE=local` is the default and retains the current `DATABASE_URL` and `localRegistrationConnectionString` checks for local registration. RDS mode rejects `DATABASE_URL` and migration credentials. In development it also rejects the local registration opt-in. In production the route stays unmounted regardless of registration flags. Neither mode may fall back to the other after a configuration or connection error. Keep `backend/prisma.config.ts` and the applied migration unchanged.
2. **Pin the RDS target.** Require `RIO_RDS_STAGE=sydney-development` and the owner-approved instance DNS endpoint in `RIO_RDS_HOST`. Accept a bare DNS name matching the known `rio-kolam-db` instance naming pattern and Sydney suffix `.ap-southeast-2.rds.amazonaws.com`. Reject IPs, aliases, URLs, custom ports, query options and wrong-region targets. A future region or instance change requires separately reviewed configuration. Pass explicit `host`, port 5432, database `rio_kolam`, user `rio_runtime`, password read from the credential file and `-c search_path=public` to `PrismaPg`. Reject inherited target, role, startup and alternate routing variables in RDS mode. Keep bounded pool size and timeouts. Use the private network path from EC2 and keep RDS ingress restricted to its approved security group.
3. **Require TLS.** Load the approved regional bundle from the absolute `RIO_RDS_CA_FILE` path. Fail closed if it is missing, empty, unreadable or invalid. Configure Node PostgreSQL with the explicit `ssl` object, the regional CA, required certificate validation and default hostname verification for the exact RDS DNS name. Supply no `connectionString` in this path, since URL SSL options can replace the explicit TLS object. Reject insecure TLS environment settings. Keep warnings and readiness errors generic. TLS regression checks and live application readiness passed. [AWS RDS TLS](https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/PostgreSQL.Concepts.General.SSL.html) · [node-postgres TLS configuration](https://node-postgres.com/features/ssl)
4. **Keep registration gates independent.** The deployed health/readiness service on `127.0.0.1:4000` never mounts registration. The local development flag continues to open only the local path. Step 9 proposes a separate, disabled-by-default entry point, service and database identity for a private test.
5. **Validated Phase 1 locally and on EC2.** `backend/test/backend-config.test.mjs` covers effective driver settings, rejected configuration and TLS overrides, invalid credential files, production registration gates and health/readiness with a stub. An ephemeral OpenSSL fixture verifies TLS acceptance for the trusted CA and correct hostname, and rejection for a wrong CA or hostname. All 13 tests passed, including the six existing loopback guard tests. Live RDS readiness passed on EC2. Private token and registration testing require separate approval.

### Environment contract

| Variable | Purpose |
|---|---|
| `RIO_DATABASE_MODE` | `local` by default, `rds` only in the approved EC2 configuration. |
| `DATABASE_URL` | Existing local PostgreSQL URL. Leave unset in RDS mode. |
| `RIO_RDS_STAGE` | Required literal `sydney-development` for this RDS integration. |
| `RIO_RDS_HOST` | Required approved RDS instance DNS endpoint, without a scheme or port. |
| `RIO_RDS_CA_FILE` | Required absolute path to the approved Sydney regional CA bundle. |
| `RIO_RDS_RUNTIME_PASSWORD_FILE` | Required absolute path to the service credential for `rio_runtime`, injected by systemd. |
| `NODE_ENV`, `PORT`, `FRONTEND_ORIGIN` | Both Sydney services require production and an unset frontend origin. Health/readiness runs on loopback port 4000. The private registration entry point is pinned to loopback port 4001. |
| `ENABLE_LOCAL_REGISTRATION` | Existing local-only opt-in. False in both RDS services. |
| `ENABLE_PRIVATE_RDS_REGISTRATION`, `RIO_PRIVATE_REGISTRATION_TOKEN_FILE` | Private entry point only. Defaults to disabled. The health-only server never mounts registration on RDS. |
| `RIO_PRIVATE_REGISTRATION_EXPIRES_AT` | Required private operator token deadline. Use the approved absolute UTC end time in `YYYY-MM-DDTHH:mm:ssZ` format. |
| `RIO_PRIVATE_RDS_PASSWORD_FILE`, `RIO_PRIVATE_REGISTRATION_FIXTURES_FILE` | Private entry point only. Absolute paths to the test login credential and approved fictional WhatsApp list. |
| `MIGRATION_DATABASE_URL` | Migration CLI only. Keep out of both application units. Existing RDS migration is complete. |

### Runtime privilege reduction applied for health and readiness

The user verified that the previous SELECT, INSERT, UPDATE and DELETE privileges on all four application tables have been removed. Health does not touch the database, and readiness uses `SELECT 1` as `rio_runtime`. The runtime retains database CONNECT and approved schema USAGE. A separately approved isolated registration test would need SELECT and INSERT on `public.participants` only for the existing Prisma insert with a returned public ID and duplicate lookup. Leave ownership, DDL and the migration ledger with `rio_migrator`. The database owner should check effective grants inherited through roles or PUBLIC whenever grants change.

**DB owner reference for the completed health/readiness rollout.** Verify both connection/schema privileges and effective table privileges, including any column grants and role memberships. Any future grant change requires separate approval.

```bash
read -rp 'Approved Sydney RDS DNS endpoint: ' RDS_HOST
PGSSLMODE=verify-full PGSSLROOTCERT=/etc/rio-kolam/ap-southeast-2-bundle.pem \
  psql -X -W -v ON_ERROR_STOP=1 -h "$RDS_HOST" -p 5432 -U rio_migrator -d rio_kolam
```

```sql
BEGIN;
SELECT current_database(), current_user;
REVOKE SELECT, INSERT, UPDATE, DELETE
ON TABLE public.participants, public.rounds, public.submissions, public.submission_images
FROM rio_runtime;

SELECT c.relname,
       has_any_column_privilege('rio_runtime', c.oid, 'SELECT') AS can_select,
       has_any_column_privilege('rio_runtime', c.oid, 'INSERT') AS can_insert,
       has_any_column_privilege('rio_runtime', c.oid, 'UPDATE') AS can_update,
       has_table_privilege('rio_runtime', c.oid, 'DELETE') AS can_delete
FROM pg_catalog.pg_class c
JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname = 'public'
  AND c.relname IN ('participants', 'rounds', 'submissions', 'submission_images', '_prisma_migrations')
ORDER BY c.relname;
SELECT has_database_privilege('rio_runtime', 'rio_kolam', 'CONNECT') AS can_connect,
       has_schema_privilege('rio_runtime', 'public', 'USAGE') AS can_use_schema,
       has_schema_privilege('rio_runtime', 'public', 'CREATE') AS can_create;
```

If all five tables show false for the listed data privileges, CONNECT and USAGE are true, and CREATE is false, run `COMMIT;`. Otherwise run `ROLLBACK;` and review role memberships, PUBLIC grants and column grants before retrying.

Keep these health-only grants throughout a private test. Step 9 proposes column-scoped grants for a separate short-lived login.

### Health-only deployment procedure

The Sydney health-only rollout is complete. These commands are retained for reference. Obtain approval before a future rollout, restart or database change.

**Manual owner prerequisites.** Approve the implementation and release SHA, private security-group path, regional CA provenance, database privilege reduction, and service credential storage. Preserve the existing local `.env`. Use a dedicated service user, a root-owned password source with mode 0600 populated through the company secret workflow, and a root-managed readable regional bundle. Never put either database password, the test token or a URL containing them in shell arguments, tracked files or Vercel settings. The systemd unit in step 6 uses the verified Sydney Node path `/usr/bin/node`.

1. As release operator, use the approved release infrastructure and pin the new reviewed revision. Keep the existing clone separate from the active service and stop on any failed command.

   ```bash
   cd '<approved-release-root>/backend'
   node --version
   npm --version
   openssl version
   npm ci && npm test && npm run prisma:validate && npm run typecheck && npm run build
   ```

2. Place the following non-secret settings in `/etc/rio-kolam/backend.env` using `sudoedit`. Replace the DNS placeholder locally. Do not copy the local `.env` or add a migration URL.

   ```dotenv
   NODE_ENV=production
   PORT=4000
   RIO_DATABASE_MODE=rds
   RIO_RDS_STAGE=sydney-development
   RIO_RDS_HOST=<approved-sydney-rds-dns-endpoint>
   RIO_RDS_CA_FILE=/etc/rio-kolam/ap-southeast-2-bundle.pem
   ENABLE_LOCAL_REGISTRATION=false
   ENABLE_PRIVATE_RDS_REGISTRATION=false
   ```

3. In the root-owned systemd unit, keep the unprivileged service user and the node path and release directory from the approved rollout. Add the following settings to `[Service]`. Use `LoadCredential` for the password and pass only the credential file path into the environment. [systemd credentials](https://www.freedesktop.org/software/systemd/man/latest/systemd.exec.html)

   ```ini
   EnvironmentFile=/etc/rio-kolam/backend.env
   LoadCredential=rds-runtime-password:/etc/rio-kolam/rds-runtime-password
   Environment=RIO_RDS_RUNTIME_PASSWORD_FILE=%d/rds-runtime-password
   ```

4. After deployment approval, verify file ownership/permissions and switch the release pointer. Start the unit and run the following checks from EC2. Expect health 200, readiness 200 and 404 for the bodyless registration probe. Readiness is only a TLS-authenticated round-trip check. Verify the effective DB role, TLS and hostname through separately approved tests, and confirm the public frontend stays disabled. If checks fail, stop the candidate service, leave registration gated, and restore only a previously approved release compatible with the existing schema.

   ```bash
   sudo stat -c '%U:%G %a %n' /etc/rio-kolam/rds-runtime-password
   sudo systemd-analyze verify /etc/systemd/system/rio-kolam-backend.service
   sudo systemctl daemon-reload
   sudo systemctl restart rio-kolam-backend.service
   systemctl is-active rio-kolam-backend.service
   curl -fsS http://127.0.0.1:4000/api/health
   curl -fsS http://127.0.0.1:4000/api/ready
   test "$(curl -sS -o /dev/null -w '%{http_code}' -X POST http://127.0.0.1:4000/api/registrations)" = 404
   ```

A later approved private registration smoke test uses the dedicated port and the SSH tunnel in step 9. Keep the default service and public frontend untouched. S3 application integration, OTP, weekly entries, judging and admin work remain separate.

## Sequential integration runbook

Steps 1–5 are preserved as the original setup runbook. Setup through the initial migration is complete per the user. Do not rerun role creation or migration. Steps 6–9 remain gated and the RDS integration proposal above supersedes the earlier runtime URL setup. Shell examples use Bash unless marked otherwise.

### 1. Confirm account, handoff and access

**Manual — AWS, repository and DNS owners.** Confirm the approved Sydney change window, VPC and security groups, resource tags, cost owner, allowance for public IPv4, retention and staging data policy. Confirm SSH source restrictions and the server host key out of band. RDS must stay private, with TCP 5432 available from the EC2 security group. Keep inbound TCP 4000/4001 closed. Decide whether external HTTPS health access is required and confirm a stable address, domain, DNS ownership and approved access rules. The one-day backup retention needs a documented recovery decision before any real data.

**Codex after approval.** Run preflight commands and report summarized version, capacity and reachability without logging endpoints or secrets. Stop if Node builds exhaust memory, disk, or CPU credits. On a constrained `t3.micro`, prefer a reviewed Linux x64 artifact built off-host or obtain approval for a capacity adjustment.

```bash
uname -m
cat /etc/os-release
free -h
df -h /
uptime
psql --version
aws --version
sudo apt-get update
apt list --upgradable
test ! -e /var/run/reboot-required || printf 'Reboot required\n'
```

Review Ubuntu security updates and the reboot plan with the operator. Once approved, run `sudo apt-get upgrade` and recheck SSH, service health and disk/credit metrics after any scheduled reboot.

### 2. Install and verify Node.js

The existing Sydney host uses `/usr/bin/node`. The signed-archive procedure below is an alternative for a new host. Verify the binary used for both the build and the unit before rollout.

**Manual.** Approve a patched Node.js 24 LTS version at or above 24.11.0 and the official release keyring. The repository engine range is `>=24.11.0 <25` and Prisma is pinned to 7.10.1. Check `x86_64` before using the Linux x64 archive.

**Codex after approval.** Install from the signed Node release or the approved internal mirror. Verify the checksum using the independently trusted Node project release keys before installing. Run as the SSH operator and elevate only the install.

```bash
(
set -euo pipefail
NODE_VERSION='<approved-24.x.y>'
NODE_ARCHIVE="node-v${NODE_VERSION}-linux-x64.tar.xz"
NODE_RELEASE="https://nodejs.org/dist/v${NODE_VERSION}"
NODE_KEYRING='<absolute-path-to-approved-node-release-keyring>'
work_dir=$(mktemp -d)
cd "$work_dir"
curl -fsSLO "$NODE_RELEASE/$NODE_ARCHIVE"
curl -fsSLO "$NODE_RELEASE/SHASUMS256.txt.asc"
gpgv --keyring "$NODE_KEYRING" --output SHASUMS256.txt SHASUMS256.txt.asc
grep -F "  $NODE_ARCHIVE" SHASUMS256.txt | sha256sum -c -
sudo install -d -m 0755 /opt/rio-node24
sudo tar -xJf "$NODE_ARCHIVE" --strip-components=1 -C /opt/rio-node24
export PATH="/opt/rio-node24/bin:$PATH"
node --version
npm --version
openssl version
)
```

[Node.js release downloads and signature guidance](https://nodejs.org/en/download)

### 3. Publish and fetch a reviewed source revision

**Manual.** Approve and publish a specific release commit through the company workflow. Local inspection shows that `HEAD` contains `frontend` but has no tracked `backend/` tree. A fresh clone must contain the backend source, lockfile, Prisma config/schema/migration and applicable frontend changes at the approved commit. Confirm the repository and release SHA. For a private repo, approve a read-only repository deploy key or a GitHub App. Create any key on the approved host, register only its public part, verify GitHub's SSH host key from company-trusted fingerprints and keep the EC2 login key separate.

For the deploy-key option, generate a fresh key as the release operator. Register the displayed public key without write access and populate `known_hosts` from the verified company-approved host key. Use the company-approved key unlock and rotation process.

```bash
install -d -m 0700 "$HOME/.ssh"
test ! -e "$HOME/.ssh/rio_repo_readonly" &&
  ssh-keygen -t ed25519 -f "$HOME/.ssh/rio_repo_readonly" -C rio-sydney-deploy
cat "$HOME/.ssh/rio_repo_readonly.pub"
export GIT_SSH_COMMAND="ssh -i $HOME/.ssh/rio_repo_readonly -o IdentitiesOnly=yes -o StrictHostKeyChecking=yes"
```

**Codex after approval.** Fetch and build the pinned revision as an unprivileged deploy user in a staging workspace. Preserve production, the local checkout and any previous EC2 release. Use the approved Node installation for the target host.

```bash
umask 022
REL='<full-reviewed-release-sha>'
REPO_SSH='<approved-company-repository-ssh-url>'
BUILD_DIR=$(mktemp -d)
git clone --no-checkout "$REPO_SSH" "$BUILD_DIR/source"
git -C "$BUILD_DIR/source" checkout --detach "$REL"
git -C "$BUILD_DIR/source" rev-parse HEAD
cd "$BUILD_DIR/source/backend"
test -f package-lock.json && test -f prisma/migrations/20261202000000_initial_core/migration.sql
npm ci
npm run prisma:validate
npm run typecheck
npm run build
```

[GitHub deploy key guidance](https://docs.github.com/en/authentication/connecting-to-github-with-ssh/managing-deploy-keys)

### 4. Verify private RDS and create separate roles

**Manual — DB owner.** Set unique passwords via the approved secret workflow and record rotation/ownership. A password prompt keeps the secret out of shell and SQL history. Use the actual RDS DNS hostname for TLS, and install a public regional CA bundle readable by the app. The admin is for setup. The migration login owns schema objects and the runtime login handles only approved application operations.

```bash
RDS_HOST='<approved-RDS-DNS-endpoint>'
RDS_CA=/etc/rio-kolam/ap-southeast-2-bundle.pem
sudo install -d -m 0755 /etc/rio-kolam
sudo curl -fsSL 'https://truststore.pki.rds.amazonaws.com/ap-southeast-2/ap-southeast-2-bundle.pem' -o "$RDS_CA"
sudo chmod 0644 "$RDS_CA"
export RDS_HOST RDS_CA
export PGSSLMODE=verify-full PGSSLROOTCERT="$RDS_CA"
psql -X -W -v ON_ERROR_STOP=1 -h "$RDS_HOST" -p 5432 -U rio_admin -d rio_kolam
```

Within that approved admin session, confirm ownership, the endpoint/role and that the names are unused. If either role already exists, review its attributes and grants before proceeding. Confirm `\conninfo` reports TLS. Verify `PUBLIC` lacks schema CREATE and review effective privileges after setup.

```sql
\conninfo
SELECT current_database(), current_user;
SELECT rolname FROM pg_roles WHERE rolname IN ('rio_migrator', 'rio_runtime');
SELECT ssl, version FROM pg_stat_ssl WHERE pid = pg_backend_pid();
```

Once those checks pass and the owner approves the grants, run this separate block:

```sql
CREATE ROLE rio_migrator LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
CREATE ROLE rio_runtime LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
\password rio_migrator
\password rio_runtime
GRANT CONNECT ON DATABASE rio_kolam TO rio_migrator, rio_runtime;
GRANT USAGE, CREATE ON SCHEMA public TO rio_migrator;
GRANT USAGE ON SCHEMA public TO rio_runtime;
SELECT has_schema_privilege('rio_runtime', 'public', 'CREATE') AS runtime_create;
```

If `runtime_create` is true, stop and have the database owner review inherited/PUBLIC grants. Health and readiness need only CONNECT and a successful `SELECT 1`. Keep the health runtime grants unchanged. Also verify backend and Prisma CLI TLS independently. [AWS regional CA bundles](https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/UsingWithRDS.SSL.html) · [Prisma pg adapter TLS](https://www.prisma.io/postgres/ssl-connection-error)

### 5. Apply the existing migration only after approval

**Manual.** Approve this database, the migration SHA, the backup/snapshot and recovery path, and the migration credentials. A staging smoke test with the exact pinned Linux CLI must confirm correct-CA/hostname success and failure with an untrusted CA or mismatched hostname. A working `psql` connection alone does not prove either Prisma TLS path. Keep the runtime and migration settings separate.

**Codex after approval.** Review the current RDS catalog and existing ledger. From the same release's backend folder, first run the following with a password prompt as the migrator:

```bash
psql -X -W -v ON_ERROR_STOP=1 -h "$RDS_HOST" -p 5432 -U rio_migrator -d rio_kolam
```

```sql
BEGIN READ ONLY;
SELECT current_database(), current_user, current_schema();
SELECT count(*) FROM pg_catalog.pg_class WHERE relnamespace = 'public'::regnamespace;
SELECT count(*) FROM pg_catalog.pg_type WHERE typnamespace = 'public'::regnamespace;
ROLLBACK;
```

Expect the reviewed empty schema for this initial migration. Exit this session, then test runtime login with `psql -X -W -v ON_ERROR_STOP=1 -h "$RDS_HOST" -p 5432 -U rio_runtime -d rio_kolam -c 'SELECT current_user, current_database();'`. Verify the pinned migration directory contains only the approved initial SQL. The Prisma CLI migration engine uses an absolute CA path with its own strict TLS options. The pg adapter uses different URL options. In the approved migration shell, execute this separate block with tracing disabled, and keep CLI output private. Confirm the strict options with the pinned CLI before authorizing deployment.

```bash
(
  set -e
  set +x
  trap 'unset MIGRATION_DATABASE_URL rio_migration_password' EXIT
  read -rsp 'RDS migration password: ' rio_migration_password
  printf '\n'
  MIGRATION_DATABASE_URL=$(printf '%s' "$rio_migration_password" | node -e '
    const fs = require("node:fs");
    const url = new URL("postgresql://" + process.env.RDS_HOST + ":5432/rio_kolam");
    url.username = "rio_migrator";
    url.password = encodeURIComponent(fs.readFileSync(0, "utf8"));
    url.search = new URLSearchParams({schema:"public",sslmode:"require",sslaccept:"strict",sslcert:process.env.RDS_CA});
    process.stdout.write(url.href);
  ')
  unset rio_migration_password
  export MIGRATION_DATABASE_URL
  npm run db:migrate
  npm exec -- prisma migrate status
)
```

Review the finished `20261202000000_initial_core` ledger entry and four application tables with the read-only SQL in [[phases/Phase-03-Database-Storage]]. Stop for unexpected schemas, CLI setup failure, TLS failure or a mismatch in migration status. Rehearse restore in an approved environment. Do not use reset, schema push or any automatic database rollback. The private test in step 9 uses the already applied schema. [Prisma migration deploy](https://www.prisma.io/docs/cli/v7/migrate/deploy) · [Prisma engine TLS options](https://prisma.github.io/prisma-engines/doc/quaint/pooled/index.html)

### 6. Deploy the backend privately with systemd

**Manual.** Approve secret storage, service identity, host configuration and restart. Follow the proposal above for the structured RDS runtime settings and systemd credential directives. Keep `DATABASE_URL` and `MIGRATION_DATABASE_URL` out of the RDS service.

**Codex after approval.** Publish the verified build under a root-owned release directory at `/opt/rio-kolam/releases/$REL` without repository credentials, environment files or Git metadata. Verify ownership, permissions and the Node version and absolute path before installing the unit with an unprivileged service account. Promote the reviewed release pointer only after validation and record its previous target. Create the service user and secret file once on a new host.

```bash
sudo useradd --system --user-group --no-create-home --shell /usr/sbin/nologin rio-kolam
sudo touch /etc/rio-kolam/backend.env
sudo chown root:root /etc/rio-kolam/backend.env
sudo chmod 0600 /etc/rio-kolam/backend.env
sudoedit /etc/rio-kolam/backend.env
sudo ln -sfn "/opt/rio-kolam/releases/$REL" /opt/rio-kolam/current
sudoedit /etc/systemd/system/rio-kolam-backend.service
```

Use this unit as the review template:

```ini
[Unit]
Description=RIO Kolam backend
Wants=network-online.target
After=network-online.target

[Service]
User=rio-kolam
Group=rio-kolam
WorkingDirectory=/opt/rio-kolam/current/backend
EnvironmentFile=/etc/rio-kolam/backend.env
LoadCredential=rds-runtime-password:/etc/rio-kolam/rds-runtime-password
Environment=RIO_RDS_RUNTIME_PASSWORD_FILE=%d/rds-runtime-password
ExecStart=/usr/bin/node dist/server.js
Restart=on-failure
RestartSec=5s
NoNewPrivileges=true
PrivateTmp=true
ProtectHome=true
ProtectSystem=strict

[Install]
WantedBy=multi-user.target
```

Ensure the service user can traverse the release directories and read the release files and CA. The service does not need file-write access to deploy. Verify liveness, readiness and the production registration gate before any proxy step.

```bash
sudo -u rio-kolam test -r /opt/rio-kolam/current/backend/dist/server.js
sudo -u rio-kolam test -r /etc/rio-kolam/ap-southeast-2-bundle.pem
sudo systemd-analyze verify /etc/systemd/system/rio-kolam-backend.service
sudo systemctl daemon-reload
sudo systemctl enable --now rio-kolam-backend
systemctl is-active rio-kolam-backend
curl -fsS http://127.0.0.1:4000/api/health
curl -fsS http://127.0.0.1:4000/api/ready
test "$(curl -sS -o /dev/null -w '%{http_code}' -X POST http://127.0.0.1:4000/api/registrations)" = 404
```

If any check fails, review sanitized service diagnostics and stop rollout. Restore the previous approved `current` symlink and restart the service only when the database schema is compatible. Database recovery is an independent approved operation.

### 7. Prepare HTTPS and Vercel configuration

**Manual.** Approve the stable DNS target and API hostname, HTTPS termination and certificate ownership, and a source-restricted operator path. If using Nginx with ACME HTTP-01, authorize port 80 access for validation and renewal as required and confirm public DNS. Alternatively use company-managed termination. Keep database and Node ports closed externally.

**Codex after approval.** For the Ubuntu Nginx option, install the approved packages, add the approved virtual host, test it and provision the certificate only in the approved change window. Proxy only the approved health route at first. A minimal review template follows:

```nginx
server {
    listen 80;
    server_name <approved-api-domain>;
    location = /api/health {
        proxy_pass http://127.0.0.1:4000;
        proxy_set_header Host $host;
    }
    location / { return 404; }
}
```

```bash
API_DOMAIN='<approved-api-domain>'
sudo apt-get install nginx certbot python3-certbot-nginx
sudoedit /etc/nginx/sites-available/rio-kolam
sudo ln -s /etc/nginx/sites-available/rio-kolam /etc/nginx/sites-enabled/rio-kolam
sudo nginx -t
sudo systemctl reload nginx
sudo certbot --nginx -d "$API_DOMAIN"
sudo certbot renew --dry-run
curl -fsS "https://$API_DOMAIN/api/health"
test "$(curl -sS -o /dev/null -w '%{http_code}' -X POST "https://$API_DOMAIN/api/registrations")" = 404
```

Check there is no public readiness or test route. Confirm certificate renewal and keep HTTP limited to redirect/challenge purposes. Next.js currently accepts the API origin only with the local build flags in development and a loopback HTTP origin. Vercel production/preview builds therefore cannot enable cloud registration by setting the current variables. Keep the live production registration flag absent or false. After a separately approved integration change, configure only a public HTTPS API origin in the correct Vercel environment, scope any nonproduction flag to the approved preview, and rebuild. API secrets stay on the backend. [Vercel environment scopes](https://vercel.com/docs/environment-variables)

### 8. Integrate the S3 SDK and validate access privately

**Manual.** Approve a dedicated development test prefix and the minimum object actions. Inspect effective bucket/instance-role scope and confirm SSE-S3, ACLs disabled, Block Public Access, and the retention policy. For application integration, maintain least-privilege key-prefix restrictions. Keep the existing instance profile, use IMDSv2, and avoid permanent access keys. Limit object delete permission to approved operations and synthetic test paths.

**Codex after approval.** Recheck role context and configuration with only necessary read permissions. The instance role may lack bucket-configuration read permissions, so use the AWS owner to verify those properties if denied.

```bash
AWS_REGION=ap-southeast-2
S3_BUCKET=rio-kolam-submissions-dev-sydney
aws sts get-caller-identity --region "$AWS_REGION" --query Arn --output text
aws s3api get-public-access-block --bucket "$S3_BUCKET" --region "$AWS_REGION"
aws s3api get-bucket-encryption --bucket "$S3_BUCKET" --region "$AWS_REGION"
aws s3api get-bucket-ownership-controls --bucket "$S3_BUCKET" --region "$AWS_REGION"
```

After SDK code approval, add an environment-selected AWS SDK v3 S3 client with `AWS_REGION` and a backend-only bucket variable. Use the default Node credential chain without a credentials parameter, and ensure no profile or environment access keys override the instance role. Test the adapter with an isolated synthetic object, confirm access/denial boundaries and clean up the test key in that approved window. Persist only object metadata once a future upload workflow is authorized. [AWS SDK credential providers](https://docs.aws.amazon.com/sdk-for-javascript/v3/developer-guide/migrate-credential-providers.html)

### 9. Private Sydney registration test plan

**Implemented — Awaiting Review.** Authorization covers the implementation and local validation. Cloud deployment and testing are Pending Approval. Approve the synthetic-only window, named operator and approved SSH source, EC2 and database owners, reviewed release SHA, test grants, cleanup owner and retention before using the commands below. The port 4000 unit, release pointer, credential and RDS role stay in place. Keep inbound ports 4000 and 4001 closed, with no proxy routes, frontend changes or S3 integration.

#### Implemented code and planned service isolation

- `dist/private-registration-server.js` requires `ENABLE_PRIVATE_RDS_REGISTRATION=true`, binds only to `127.0.0.1:4001` and exposes `POST /api/registrations`. The separate unit uses its own unprivileged account and root-owned release, runs for a bounded time and never auto-starts or restarts. The existing server entry point and local behavior are preserved.
- The private entry point reuses the Sydney RDS target validator and TLS configuration, pins `rio_kolam` and `rio_private_registration_test`, and rejects the health service credential. The unit supplies a separate password, operator token and approved number list through systemd `LoadCredential`. Use approved secret storage on the client. Keep secrets out of command lines, URLs, shell history, tracked files and logs.
- Operator authentication compares a 32-byte, base64url-encoded token in constant time before parsing and rejects it at or after the approved absolute UTC deadline. Missing, malformed or elapsed deadlines prevent startup. A second check after body parsing blocks database work if the deadline passes while the body is arriving. The shared router enforces the fixed Origin `http://127.0.0.1:4401`, rate limit, 8 KB JSON cap, registration validation and normalization. The private service accepts only configured numbers in `+12025550100–+12025550199` and the exact offline fixture fields shown below. There is no browser CORS opt-in.

#### EC2 release and service commands

Run only after cloud approval, from the reviewed repository checkout on EC2, with tracing off. Check the release SHA and use the established Node installation.

```bash
set +x
set -o pipefail
REL='<approved-full-release-sha>'
test "$(git rev-parse HEAD)" = "$REL" && test -z "$(git status --porcelain)" || exit 1
cd backend
/usr/bin/node --version
npm ci && npm test && npm run prisma:validate && npm run typecheck && npm run build || exit 1
RELEASE="/opt/rio-kolam/private-registration-releases/$REL"
sudo install -d -o root -g root -m 0755 /opt/rio-kolam/private-registration-releases
sudo mkdir -m 0755 "$RELEASE" || exit 1
sudo cp -R dist node_modules package.json "$RELEASE/"
sudo chown -R root:root "$RELEASE"
sudo chmod -R go-w "$RELEASE"
sudo ln -sfn "$RELEASE" /opt/rio-kolam/private-registration-current
sudo useradd --system --user-group --no-create-home --shell /usr/sbin/nologin rio-kolam-private
sudo install -d -m 0700 -o root -g root /etc/rio-kolam/private-registration
sudo install -m 0600 -o root -g root /dev/null /etc/rio-kolam/private-registration/db-password
sudo install -m 0600 -o root -g root /dev/null /etc/rio-kolam/private-registration/operator-token
sudo systemd-ask-password 'Private registration database password' |
  sudo tee /etc/rio-kolam/private-registration/db-password >/dev/null || exit 1
sudo systemd-ask-password 'Approved 32-byte base64url operator token' |
  sudo tee /etc/rio-kolam/private-registration/operator-token >/dev/null || exit 1
sudo install -m 0600 -o root -g root /dev/null /etc/rio-kolam/private-registration/fixtures
sudoedit /etc/rio-kolam/private-registration/fixtures
sudo install -m 0600 -o root -g root /dev/null /etc/rio-kolam/private-registration/service.env
sudoedit /etc/rio-kolam/private-registration/service.env
sudoedit /etc/systemd/system/rio-kolam-private-registration.service
```

Use the approved vault to generate and share a unique 32-byte random token encoded as unpadded base64url. Enter one approved normalized fictional number per line in `fixtures`. Put only the following non-secret settings in `service.env`.

```dotenv
NODE_ENV=production
PORT=4001
ENABLE_PRIVATE_RDS_REGISTRATION=true
RIO_DATABASE_MODE=rds
RIO_RDS_STAGE=sydney-development
RIO_RDS_HOST=<approved-sydney-rds-dns-endpoint>
RIO_RDS_CA_FILE=/etc/rio-kolam/ap-southeast-2-bundle.pem
RIO_PRIVATE_REGISTRATION_EXPIRES_AT=<approved-UTC-end-in-YYYY-MM-DDTHH:mm:ssZ-format>
```

```ini
[Unit]
Description=RIO private Sydney registration test
After=network-online.target
Wants=network-online.target

[Service]
User=rio-kolam-private
Group=rio-kolam-private
WorkingDirectory=/opt/rio-kolam/private-registration-current
EnvironmentFile=/etc/rio-kolam/private-registration/service.env
LoadCredential=db-password:/etc/rio-kolam/private-registration/db-password
LoadCredential=operator-token:/etc/rio-kolam/private-registration/operator-token
LoadCredential=fixtures:/etc/rio-kolam/private-registration/fixtures
Environment=RIO_PRIVATE_RDS_PASSWORD_FILE=%d/db-password
Environment=RIO_PRIVATE_REGISTRATION_TOKEN_FILE=%d/operator-token
Environment=RIO_PRIVATE_REGISTRATION_FIXTURES_FILE=%d/fixtures
ExecStart=/usr/bin/node dist/private-registration-server.js
RuntimeMaxSec=30min
Restart=no
NoNewPrivileges=true
PrivateTmp=true
ProtectHome=true
ProtectSystem=strict
```

Set the environment deadline to the same approved UTC end used for PostgreSQL `VALID UNTIL` below. Establish the deadline once for the issued token and retain it across restarts. Keep the systemd runtime limit as an additional bound and stop the unit at the approved UTC end. Prepare the SSH and database access below before starting the unit.

```bash
sudo systemd-analyze verify /etc/systemd/system/rio-kolam-private-registration.service
sudo systemctl daemon-reload
sudo systemctl start rio-kolam-private-registration
systemctl is-active rio-kolam-private-registration
ss -ltn 'sport = :4000 or sport = :4001'
curl -fsS http://127.0.0.1:4000/api/health
curl -fsS http://127.0.0.1:4000/api/ready
test "$(curl -sS -o /dev/null -w '%{http_code}' -X POST http://127.0.0.1:4000/api/registrations)" = 404
```

#### Access and minimum grants

The EC2 owner authorizes a named, key-only SSH operator account, over the existing source-restricted SSH path. Limit local forwarding to `127.0.0.1:4001` with `PermitOpen` and disable shell/session channels, remote forwarding and agent forwarding for that account. Verify the host key out of band and test that alternate destinations and shell sessions are denied. From the operator workstation, use the loopback-only tunnel below and call `http://127.0.0.1:4401/api/registrations` using an approved CLI client with proxying and debug traces disabled. [OpenSSH server configuration](https://man.openbsd.org/sshd_config#PermitOpen)

```text
Match User <approved-operator-account>
    AuthenticationMethods publickey
    AllowTcpForwarding local
    PermitOpen 127.0.0.1:4001
    MaxSessions 0
    AllowAgentForwarding no
    AllowStreamLocalForwarding no
    X11Forwarding no
    PermitTunnel no
Match all
```

The EC2 owner saves this scoped configuration through the approved SSH access workflow, restricts the operator key to the approved source and expiry, and keeps the existing admin session open while validating and reloading SSH. Verify the effective values for the approved account and source before starting the service.

```bash
sudoedit /etc/ssh/sshd_config.d/90-rio-private-registration.conf
sudo sshd -t
sudo sshd -T -C 'user=<approved-operator-account>,host=<approved-source-host>,addr=<approved-source-ip>' |
  grep -E '^(authenticationmethods|allowtcpforwarding|permitopen|maxsessions|allowagentforwarding|allowstreamlocalforwarding|x11forwarding|permittunnel) '
sudo systemctl reload ssh
```

```bash
ssh -N -o IdentitiesOnly=yes -o ExitOnForwardFailure=yes -o StrictHostKeyChecking=yes \
  -i '<approved-operator-key-path>' \
  -L 127.0.0.1:4401:127.0.0.1:4001 '<approved-ssh-user>@<approved-ec2-host>'
```

The database owner uses a separate authorized TLS session for grants, readback and cleanup. Prisma 7.10.1 includes `created_at` in INSERT despite its database default, returns `id` and `public_id` on insertion, and reads `whatsapp` and `id` for duplicate detection. The test uses the following column grants. Verify effective privileges including PUBLIC grants and role membership, RDS login expiry, and the absence of write rights for `rio_runtime`. No application role needs UPDATE, DELETE, TRUNCATE, schema CREATE, access to other application tables or access to the migration ledger. [PostgreSQL INSERT privileges](https://www.postgresql.org/docs/17/sql-insert.html) · [PostgreSQL column grants](https://www.postgresql.org/docs/17/sql-grant.html)

```bash
PGSSLMODE=verify-full PGSSLROOTCERT=/etc/rio-kolam/ap-southeast-2-bundle.pem \
  psql -X -W -v ON_ERROR_STOP=1 -h '<approved-sydney-rds-dns-endpoint>' -p 5432 -U '<approved-dba-role>' -d rio_kolam
```

```sql
CREATE ROLE rio_private_registration_test NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE
  NOINHERIT NOREPLICATION NOBYPASSRLS CONNECTION LIMIT 2;
\password rio_private_registration_test
BEGIN;
GRANT CONNECT ON DATABASE rio_kolam TO rio_private_registration_test;
GRANT USAGE ON SCHEMA public TO rio_private_registration_test;
GRANT INSERT (id, public_id, whatsapp, name, relation_name, age, email, locality, address, consent_at, created_at, updated_at)
  ON public.participants TO rio_private_registration_test;
GRANT SELECT (id, public_id, whatsapp) ON public.participants TO rio_private_registration_test;
SELECT column_name,
       has_column_privilege('rio_private_registration_test','public.participants',column_name,'INSERT') AS can_insert,
       has_column_privilege('rio_private_registration_test','public.participants',column_name,'SELECT') AS can_select,
       has_column_privilege('rio_private_registration_test','public.participants',column_name,'UPDATE') AS can_update
FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'participants'
ORDER BY ordinal_position;
SELECT has_schema_privilege('rio_private_registration_test', 'public', 'CREATE') AS can_create,
       has_table_privilege('rio_private_registration_test','public.participants','DELETE,TRUNCATE') AS can_remove,
       has_any_column_privilege('rio_runtime','public.participants','INSERT,UPDATE,SELECT') AS health_has_data_access;
SELECT c.relname,
       has_any_column_privilege('rio_private_registration_test', c.oid, 'SELECT,INSERT,UPDATE,REFERENCES')
       OR has_table_privilege('rio_private_registration_test',c.oid,'DELETE,TRUNCATE,TRIGGER,MAINTAIN') AS has_access
FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname = 'public' AND c.relname IN ('rounds','submissions','submission_images','_prisma_migrations');
SELECT EXISTS (SELECT 1 FROM pg_auth_members WHERE member = 'rio_private_registration_test'::regrole) AS inherits_roles;
```

Review these results while the transaction is open. Use `ROLLBACK;` if any permission differs from the plan. Only enable login after the check passes and the approved UTC window is open.

```sql
ALTER ROLE rio_private_registration_test LOGIN VALID UNTIL '<approved-utc-end-timestamp>';
COMMIT;
```

#### Manual execution and cleanup after approval

1. The DBA records the UTC run window and verifies that none of the reserved fictional fixture numbers exists in RDS before opening the test. Keep the run manifest of exact fixture numbers and returned IDs in protected operator storage. Stop if a fixture collides. The EC2 owner checks that port 4000 still returns health and readiness 200 and registration 404, then starts the isolated test unit and verifies the listener and SSH restriction.
2. The named operator runs the matrix in [[14-Testing-Plan]] through the tunnel. The DBA checks the rows by exact fixture and returned public ID, verifying normalized WhatsApp, expected fields and timestamps using counts and match flags wherever possible. Record sanitized status codes and counts. Record and investigate any successful insert with a lost response by the prechecked fixture, test marker and bounded run window before cleanup.
3. Stop the test unit and close the tunnel. Disable login for the test role, verify its sessions are closed, and have the DBA revoke test grants and remove the temporary role after confirming it owns no objects. Remove the temporary operator access and invalidate the test credentials. Keep port 4000 and `rio_runtime` untouched.
4. The DBA reviews the exact test rows in a transaction using returned public ID, normalized fictional number, fixture marker and the UTC run window. Compare the locked target rows with the manifest, and confirm they have no dependent submissions. Delete only the verified rows using those same predicates, compare the deleted row count with the expected count and verify no fixture rows remain. Roll back and investigate any mismatch or dependent record. Never use a date-only, pattern-only or table-wide delete. Commit only after the scoped checks match. Live-row deletion does not remove an existing backup copy. Record the backup retention limit and dispose of temporary client files and the protected manifest according to the approved retention.
5. Verify port 4001 is closed, port 4000 still responds with 200 for health/readiness and 404 for registration, and the test login and grants are gone. Record the reviewed release, sanitized test results, row counts and teardown outcome before closing the test window.

**Operator request commands.** Use Bash with `curl` and `jq`, an approved tunnel, and two prechecked numbers from the installed list. Keep responses in the protected work directory for the DBA handoff. Use the [testing matrix](14-Testing-Plan.md) for the remaining malformed and missing-field cases.

```bash
set +x
umask 077
WORK=$(mktemp -d)
API=http://127.0.0.1:4401/api/registrations
NUMBER_A='<first-approved-fictional-number>'
NUMBER_B='<second-approved-fictional-number>'
ALT_A='<same-first-number-with-spaces-or-parentheses>'
read -rsp 'Operator token from approved vault: ' OPERATOR_TOKEN
printf '\n'
[[ "$OPERATOR_TOKEN" =~ ^[A-Za-z0-9_-]{43}$ ]] || exit 1
request() {
  printf 'header = "Authorization: Bearer %s"\n' "$OPERATOR_TOKEN" |
    curl --disable --config - --noproxy '*' --max-time 10 -sS \
      -H 'Origin: http://127.0.0.1:4401' -H 'Content-Type: application/json' \
      --data-binary @"$1" -o "$2" -w '%{http_code}\n' "$API"
}
curl --disable --noproxy '*' --max-time 10 -sS -o /dev/null -w '%{http_code}\n' \
  -H 'Content-Type: application/json' --data-binary '{broken' "$API"
# Expect 401.
jq -n --arg n "$NUMBER_A" '{fullName:"RIO Synthetic Participant",relation:"RIO Synthetic Relation",
  age:30,whatsapp:$n,locality:"RIO Test Locality",address:"RIO Test Address",accepted:true,eligible:true}' > "$WORK/a.json"
request "$WORK/a.json" "$WORK/created-a.json" # 201
jq --arg n "$ALT_A" '.whatsapp=$n' "$WORK/a.json" > "$WORK/duplicate.json"
request "$WORK/duplicate.json" "$WORK/duplicate-response.json" # 409
jq 'del(.fullName) | .age=17 | .email="invalid"' "$WORK/a.json" > "$WORK/invalid.json"
request "$WORK/invalid.json" "$WORK/invalid-response.json" # 422
jq --arg n "$NUMBER_B" '.whatsapp=$n' "$WORK/a.json" > "$WORK/b.json"
request "$WORK/b.json" "$WORK/created-b1.json" &
first=$!
request "$WORK/b.json" "$WORK/created-b2.json" &
second=$!
wait "$first" "$second" # One 201 and one 409.
unset OPERATOR_TOKEN
```

**DBA verification and cleanup.** Preflight before starting the service by substituting both approved normalized fixtures below. Expect zero matches. Capture the exact returned IDs for all successful inserts and reconcile any lost responses against the preflight, fixed fixture marker and UTC window before any deletion.

```sql
\set number_a '<first-approved-fictional-number>'
\set number_b '<second-approved-fictional-number>'
SELECT count(*) FROM public.participants WHERE whatsapp IN (:'number_a', :'number_b');
-- After the requests, verify the two rows by comparing against the returned IDs.
\set id_a '<returned-public-id-for-first-number>'
\set id_b '<returned-public-id-for-second-number>'
SELECT COUNT(*) AS matched,
       COUNT(*) FILTER (WHERE email IS NULL AND consent_at IS NOT NULL AND age = 30
         AND name = 'RIO Synthetic Participant' AND relation_name = 'RIO Synthetic Relation'
         AND locality = 'RIO Test Locality' AND address = 'RIO Test Address') AS expected_values
FROM public.participants WHERE (public_id, whatsapp) IN ((:'id_a', :'number_a'), (:'id_b', :'number_b'));
```

Stop the service first with `sudo systemctl stop rio-kolam-private-registration` and close the operator tunnel. The DBA disables the test login and confirms no sessions remain before revoking the grants.

```sql
ALTER ROLE rio_private_registration_test NOLOGIN;
SELECT count(*) AS remaining_sessions FROM pg_stat_activity WHERE usename = 'rio_private_registration_test';
-- After the count is zero, remove the grants and login. DROP ROLE fails if dependencies remain.
REVOKE INSERT (id, public_id, whatsapp, name, relation_name, age, email, locality, address, consent_at, created_at, updated_at),
       SELECT (id, public_id, whatsapp) ON public.participants FROM rio_private_registration_test;
REVOKE USAGE ON SCHEMA public FROM rio_private_registration_test;
REVOKE CONNECT ON DATABASE rio_kolam FROM rio_private_registration_test;
DROP ROLE rio_private_registration_test;
```

The example cleanup below is for the two successful rows in the matrix. If a run stops early, the DBA must reconcile the manifest first and adjust its exact list to match the independently verified inserts. Keep `ON_ERROR_STOP` enabled. A failed assertion leaves the transaction uncommittable. Confirm local RDS backup retention with the owner before opening the test window.

```sql
\set start_utc '<approved-run-start-ISO-8601-UTC>'
\set end_utc '<actual-service-stop-ISO-8601-UTC>'
BEGIN;
SET LOCAL lock_timeout = '5s';
CREATE TEMP TABLE rio_test_targets (public_id text PRIMARY KEY, whatsapp text UNIQUE NOT NULL)
  ON COMMIT DROP;
INSERT INTO rio_test_targets VALUES (:'id_a', :'number_a'), (:'id_b', :'number_b');
CREATE TEMP TABLE rio_test_window ON COMMIT DROP AS
  SELECT :'start_utc'::timestamptz AS opened, :'end_utc'::timestamptz AS closed;
DO $$
DECLARE
  expected integer;
  matched integer;
  deleted integer;
BEGIN
  SELECT count(*) INTO expected FROM rio_test_targets;
  IF expected = 0 OR EXISTS (SELECT 1 FROM rio_test_targets
      WHERE whatsapp !~ '^[+]120255501[0-9]{2}$'
         OR public_id !~ '^RIO-[0-9a-f-]{36}$') THEN
    RAISE EXCEPTION 'Missing or invalid synthetic fixture manifest';
  END IF;
  PERFORM p.id FROM public.participants p JOIN rio_test_targets t USING (public_id, whatsapp)
    CROSS JOIN rio_test_window w
    WHERE p.created_at BETWEEN w.opened AND w.closed AND p.name = 'RIO Synthetic Participant'
      AND p.relation_name = 'RIO Synthetic Relation' AND p.address = 'RIO Test Address'
      AND p.locality = 'RIO Test Locality' AND p.age = 30
      AND (p.email IS NULL OR p.email = 'rio-test@example.com')
    FOR UPDATE OF p;
  GET DIAGNOSTICS matched = ROW_COUNT;
  IF matched <> expected OR EXISTS (SELECT 1 FROM public.submissions s
      JOIN public.participants p ON p.id = s.participant_id
      JOIN rio_test_targets t ON t.public_id = p.public_id AND t.whatsapp = p.whatsapp) THEN
    RAISE EXCEPTION 'Fixture mismatch or dependent submission';
  END IF;
  DELETE FROM public.participants p USING rio_test_targets t, rio_test_window w
    WHERE p.public_id = t.public_id AND p.whatsapp = t.whatsapp
      AND p.created_at BETWEEN w.opened AND w.closed AND p.name = 'RIO Synthetic Participant'
      AND p.relation_name = 'RIO Synthetic Relation' AND p.address = 'RIO Test Address'
      AND p.locality = 'RIO Test Locality' AND p.age = 30
      AND (p.email IS NULL OR p.email = 'rio-test@example.com');
  GET DIAGNOSTICS deleted = ROW_COUNT;
  IF deleted <> expected OR EXISTS (SELECT 1 FROM public.participants p JOIN rio_test_targets t USING (whatsapp)) THEN
    RAISE EXCEPTION 'Unexpected cleanup count';
  END IF;
  RAISE NOTICE 'Removed % synthetic rows', deleted;
END $$;
COMMIT;
```

The EC2 owner removes only the private test credentials and scoped operator access. Remove the operator's authorized key through the approved access workflow, remove the SSH drop-in if created solely for this test, and validate the config before reloading. The operator disposes of the response files after the DBA handoff and approved retention period.

```bash
sudo rm -- /etc/rio-kolam/private-registration/db-password /etc/rio-kolam/private-registration/operator-token
sudo rm -- /etc/ssh/sshd_config.d/90-rio-private-registration.conf
sudo sshd -t && sudo systemctl reload ssh
ss -ltn 'sport = :4000 or sport = :4001'
curl -fsS http://127.0.0.1:4000/api/health
curl -fsS http://127.0.0.1:4000/api/ready
test "$(curl -sS -o /dev/null -w '%{http_code}' -X POST http://127.0.0.1:4000/api/registrations)" = 404
```

## Infrastructure policy reference

### Prerequisites for further provisioning and a future Mumbai environment

Phase 04 local registration passed manual review on 2026-12-02. The Sydney inventory above reflects work already completed by the user. Apply this reference checklist to additional resources or a separate Mumbai environment only after approval.

- **Account and authority.** Confirm the company account and project allocation, target environment, cost centre and tags, resource owner, region/data residency, and staging/production separation. Confirm SSO/MFA, permission boundaries, SCPs and approved resource names. Use a read-only discovery permission set first.
- **IAM discovery and provisioning.** Ask the cloud owner to verify RDS describe access for instances, subnets, versions and orderable classes, EC2 describe access for VPCs, subnets, AZs, routes and security groups, and S3 list/configuration read access limited to allocated buckets. If separately approved, scope the provisioning role to `rds:CreateDBInstance`, `rds:CreateDBSubnetGroup`, tagging, and approved parameter/modify actions. For S3 scope `s3:CreateBucket`, bucket tagging, encryption, ownership, public access block, policy, lifecycle and versioning actions to the allocated bucket. Have the network owner handle approved EC2 network changes. Permit `iam:PassRole`, service-linked role creation and KMS/Secrets Manager actions only when required by the chosen design and constrained to its roles, keys or secrets. Review dependent actions and organisation policies before approval. [RDS IAM actions](https://docs.aws.amazon.com/service-authorization/latest/reference/list_rds.html) · [S3 IAM actions](https://docs.aws.amazon.com/service-authorization/latest/reference/list_s3.html)
- **RDS configuration.** Confirm the backend hosting/network path, PostgreSQL 17 minor and instance class availability in the approved region. Test Prisma compatibility and the reviewed migration in staging. Approve Single-AZ or Multi-AZ, instance class, gp3 size and autoscaling ceiling, connection budget/pool sizing, encryption key ownership, CA and parameter group, maintenance/upgrade windows, backup and snapshot retention, restore requirements, monitoring, and deletion protection. [PostgreSQL versions on RDS](https://docs.aws.amazon.com/AmazonRDS/latest/PostgreSQLReleaseNotes/postgresql-versions.html)
- **Network and TLS.** Allocate private subnets with free IPs in at least two AZs for an RDS DB instance subnet group, with VPC DNS and approved routes. Keep RDS non-public. Allow TCP 5432 from the approved backend security group and a separately approved migration runner or private access path. Plan VPN or a company-managed tunnel for operators, and an S3 gateway endpoint if applicable. Require TLS with the RDS CA and hostname verification for both the Prisma adapter and migration CLI. Confirm approved rotation and connectivity from the actual backend host. [RDS in a VPC](https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/USER_VPC.WorkingWithRDSInstanceinaVPC.html) · [RDS PostgreSQL TLS](https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/PostgreSQL.Concepts.General.SSL.html)
- **S3 configuration.** Approve environment-specific private buckets/prefixes and retention policy. Keep all S3 Block Public Access settings, Bucket owner enforced and ACLs disabled. Enforce HTTPS, select SSE-S3 or approved SSE-KMS, and decide versioning, lifecycle, incomplete multipart cleanup, access logging and privacy retention. Permit only short-lived scoped photo access through backend authorization. Add exact approved CORS origins and verbs only if browser-direct transfers are approved. [S3 Block Public Access](https://docs.aws.amazon.com/AmazonS3/latest/userguide/access-control-block-public-access.html)
- **Workload identities and secrets.** Use short-lived workload role credentials through the selected host. Scope S3 `GetObject` and `PutObject` to the approved prefix. Add `DeleteObject`, prefix-restricted `ListBucket`, multipart permissions and key-specific KMS permissions only for approved operations. Use distinct RDS runtime and migration users or separately approved IAM database authentication with token refresh. Restrict `GetSecretValue` and any decrypt permission to the required secret and key. Keep secrets in the approved store and out of the frontend, Git and Obsidian.
- **Budget and sign-off.** Get finance approval for staging and production estimates, alert thresholds, tags and cost owner. Include availability, backups, storage and requests, networking and egress, secrets and keys, monitoring, taxes, and backend hosting. See [[16-Resource-Requirements]] for the illustrative estimate.

The developer or AWS owner confirms the assignment, provides temporary role access without sharing credentials, approves the region/network and retention choices, and obtains finance and provisioning approval. Codex can later validate assigned capabilities read-only, prepare a scoped policy and provisioning plan for review, and once authorized validate resources, TLS, private object access, and staging migration and rollback checks.
