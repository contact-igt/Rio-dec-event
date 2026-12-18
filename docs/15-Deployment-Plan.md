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

**Cloud testing and teardown completed — Awaiting Review.** The approved 08:00–08:30 UTC window covered the synthetic registration test on the isolated loopback service. The procedures below are retained as the reference for any separately approved rerun. The port 4000 unit, release pointer, credential and RDS role stay in place. Keep inbound ports 4000 and 4001 closed.

**Preparation checkpoint on 2026-12-03.** The user reported that EC2 built `d41262851f24695fd02e68cacffbc61f6694f680`, passed 17 tests with one skipped, and that the temporary RDS role has the verified minimum column grants with login disabled. Read-only EC2 checks confirmed the release directory and build components are root-owned and present, the compiled private entry point passes Node syntax checking, and the regional CA is root-owned. Port 4000 alone listens on loopback. Health and readiness returned HTTP 200 and its registration route returned 404. The private unit is not loaded, the private service account is absent, and the private release pointer has no symlink.

**Privileged preparation complete on 2026-12-03.** The root-owned private symlink points to the staged release above. The dedicated `rio-kolam-private` account has its own group and a nologin shell. The protected directory is root-owned with mode 0700. Its four files are root-owned with mode 0600. The database password, operator token and fixture files were created empty. The environment contains `ENABLE_PRIVATE_RDS_REGISTRATION=false` and leaves the RDS host and deadline unset. The root-owned unit at `/etc/systemd/system/rio-kolam-private-registration.service` has mode 0644 and passed `systemd-analyze verify`. The private account can read the regional CA and release entry point. The private unit was left stopped, port 4001 had no listener and the port 4000 service PID stayed unchanged. The systemd daemon was not reloaded during preparation.

**Credentials and fixtures staged on 2026-12-03.** The owner reported that manual credential entry and token-format validation passed. SSH verified both credential files are regular, nonempty, root-owned with mode 0600, in a mode-0700 root-owned directory. Two reserved fictional numbers are staged in the protected fixture file. The DBA must verify that both numbers are unused in RDS before testing. The private environment remains disabled, the unit is stopped and port 4000 was left unchanged.

Skip completed checkout, build, copy, symlink, account, file creation, credential entry, unit installation and grants. Confirm the named operator, SSH source and approved key before setting up restricted forwarding. Configure the exact RDS hostname and absolute UTC deadline and activate the temporary login only after the operator, test window, activation and cleanup ownership are explicitly approved.

The demonstration sequence is the private registration cloud test and scoped cleanup, then private S3 photo uploads and integration with the website registration form. Demonstrate the synthetic participant records in pgAdmin and the uploaded photos in the AWS S3 console. A participant preview page and admin dashboard are deferred. S3 application integration and website form integration require separate approval. Public registration stays disabled during this test.

#### Implemented code and planned service isolation

- `dist/private-registration-server.js` requires `ENABLE_PRIVATE_RDS_REGISTRATION=true`, binds only to `127.0.0.1:4001` and exposes `POST /api/registrations`. The separate unit uses its own unprivileged account and root-owned release, runs for a bounded time and never auto-starts or restarts. The existing server entry point and local behavior are preserved.
- The private entry point reuses the Sydney RDS target validator and TLS configuration, pins `rio_kolam` and `rio_private_registration_test`, and rejects the health service credential. The unit supplies a separate password, operator token and approved number list through systemd `LoadCredential`. Use approved secret storage on the client. Keep secrets out of command lines, URLs, shell history, tracked files and logs.
- Operator authentication compares a 32-byte, base64url-encoded token in constant time before parsing and rejects it at or after the approved absolute UTC deadline. Missing, malformed or elapsed deadlines prevent startup. A second check after body parsing blocks database work if the deadline passes while the body is arriving. The shared router enforces the fixed Origin `http://127.0.0.1:4401`, rate limit, 8 KB JSON cap, registration validation and normalization. The private service accepts only configured numbers in `+12025550100–+12025550199` and the exact offline fixture fields shown below. There is no browser CORS opt-in.

#### EC2 release and service commands

Run the applicable preparation steps on EC2 with tracing off and the required terminal confirmation. The active-window environment below is for the later approved test. Verify the prepared unit without starting or enabling it.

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
sudo install -m 0600 -o root -g root /dev/null /etc/rio-kolam/private-registration/fixtures
sudoedit /etc/rio-kolam/private-registration/fixtures
sudo install -m 0600 -o root -g root /dev/null /etc/rio-kolam/private-registration/service.env
sudoedit /etc/rio-kolam/private-registration/service.env
sudoedit /etc/systemd/system/rio-kolam-private-registration.service
```

**Manual credential entry on EC2.** Use the approved vault to retrieve the temporary test role password and generate a unique 32-byte random operator token encoded as unpadded base64url. Enter each value at the corresponding masked prompt. These commands write to the existing protected files and do not activate the unit or the database login.

```bash
set +x
set -o pipefail
sudo -v || exit 1
systemd-ask-password 'Private registration database password' |
  sudo -n tee /etc/rio-kolam/private-registration/db-password >/dev/null || exit 1
systemd-ask-password 'Approved 32-byte base64url operator token' |
  sudo -n tee /etc/rio-kolam/private-registration/operator-token >/dev/null || exit 1
```

After activation approval, enter one approved normalized fictional number per line in `fixtures`. Put only the following non-secret settings in `service.env`.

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

**Operator checkpoint on 2026-12-03.** The project owner is the proposed operator. EC2 confirmed the source of the existing authorized SSH session. The separate `rio-kolam-operator` account is staged with a locked password, a nologin shell and no enrolled key. The pending SSH policy passed syntax and effective-setting checks for the observed source. It remains outside the active SSH include path and no SSH reload was performed. Confirm the observed address against the approved source before installing the public key. For the approved window only, pin the key to that source and expiry in the dedicated root-managed authorized-keys location.

**RDS and operator checkpoint on 2026-12-03.** The DBA reported verified TLS through the existing `rio_admin` login, zero collisions for the two fictional fixtures, and a disabled temporary registration login. No password reset was performed. The dedicated local SSH private key was verified passphrase-protected. Only its public key is staged on EC2 outside the active SSH configuration.

**Token rotation:** The exposed operator token was invalidated by clearing its protected file while the private service was stopped. After the shorter prompt timed out, the masked EC2 prompt was reopened with a 15-minute timeout. The rotation validates the fresh token’s canonical 32-byte base64url format, then replaces the protected file without emitting the value. Do not reuse the exposed token.

**Format investigation:** Two masked submissions were rejected and no replacement was installed. Synthetic tests against the deployed validator confirmed that it accepts 43 unpadded base64url characters representing exactly 32 bytes, with no newline, one LF or one CRLF. The previous prompt wrapper required one LF and 44 total bytes, so it rejected two encodings the application accepts. Both rejected padding, ordinary Base64, hex, extra whitespace, a BOM and noncanonical final bits. The rejected inputs were discarded, and their exact format could not be established.

**Automated rotation verified:** With the user's approval, generated 32 random bytes on EC2 and atomically installed the canonical 43-character, unpadded base64url token with one LF in the root-owned mode-0600 credential file. Verified length, canonical round trip and permissions on EC2, then verified delivery into the authorized client process through the existing SSH connection. The value was not displayed, logged or stored locally. The private service remained stopped and port 4000 was unchanged.

**Previous window closed:** During 07:15–07:45 UTC on 2026-12-03, the owner verified restricted SSH authentication and Windows port 4401 forwarding, started the isolated backend, and observed HTTP 401 for an unauthorized request. The owner stopped the private unit, restored the registration flag to false and disabled the test login. At 07:45 UTC, the scheduled SSH teardown completed. Follow-up verified both the prior key and the SSH drop-in absent, port 4001 closed, and port 4000 still active with PID 12827. A separate TLS-verified `rio_admin` read-only query returned zero synthetic rows and confirmed the temporary role login was disabled.

**Completed window:** 2026-12-03 08:00–08:30 UTC. The restricted key, private service deadline and temporary RDS password expiry used this end time. The private service ran on port 4001 with `ENABLE_PRIVATE_RDS_REGISTRATION=true` only during testing. Authenticated validation returned HTTP 422, successful requests returned HTTP 201, and normalized and concurrent duplicate attempts returned HTTP 409. The TLS-verified DBA session matched both returned IDs and fixture details in RDS, removed the exact two rows and retired the temporary role. Final count was zero. The private unit is stopped, its flag is false, the temporary SSH access is revoked, and the private test credential files have been cleared. Port 4000 remains on PID 12827.

In the existing authenticated `rio_admin` psql session, the owner runs the staged window driver with `\i /tmp/rio-kolam-20261203-0800/driver.sql`. The driver checks the session identity, TLS, UTC window and disabled test-role state. It activates only the approved temporary role after the tunnel is ready. It waits for an exact two-fixture manifest and verified service shutdown before readback and scoped cleanup. A missing manifest results in login disablement without row deletion.

Generate a dedicated passphrase-protected key on the existing Windows workstation. If OpenSSH is already prompting, enter a nonempty passphrase directly in that window and repeat it. Keep the private key there. Use only the `.pub` file for enrollment after access approval.

```powershell
$operatorKey = Join-Path $env:USERPROFILE '.ssh/rio-kolam-operator'
if ((Test-Path -LiteralPath $operatorKey) -or (Test-Path -LiteralPath "$operatorKey.pub")) {
    throw 'Operator key already exists. Verify it before reuse.'
}
ssh-keygen -t ed25519 -a 64 -f $operatorKey -C 'rio-private-registration-operator'
```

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

**Read-only collision preflight before the window.** The proposed DBA owner uses existing authorized `rio_admin` access in their EC2 terminal. Enter the approved Sydney DNS endpoint and provide the database password only to the masked `psql` prompt. The temporary application role stays disabled. Report only the collision count, TLS status and login-disabled flag.

```bash
read -rp 'Approved Sydney RDS DNS endpoint: ' RDS_HOST
PGSSLMODE=verify-full PGSSLROOTCERT=/etc/rio-kolam/ap-southeast-2-bundle.pem \
  psql -X -W -v ON_ERROR_STOP=1 -h "$RDS_HOST" -p 5432 -U rio_admin -d rio_kolam \
  -c "BEGIN READ ONLY;
      SELECT current_user AS dba_role, current_database() AS database,
             (SELECT ssl FROM pg_stat_ssl WHERE pid = pg_backend_pid()) AS tls;
      SELECT count(*) AS fixture_collisions FROM public.participants
        WHERE whatsapp IN ('+12025550100', '+12025550101');
      SELECT NOT rolcanlogin AS temporary_login_disabled
        FROM pg_roles WHERE rolname = 'rio_private_registration_test';
      ROLLBACK;"
```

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
read -rp 'Existing authorized EC2 SSH destination (user@host): ' EC2_OWNER
read -rp 'Existing authorized EC2 SSH identity path: ' EC2_OWNER_KEY
OPERATOR_TOKEN=$(ssh -o BatchMode=yes -o StrictHostKeyChecking=yes -o IdentitiesOnly=yes \
  -i "$EC2_OWNER_KEY" -- "$EC2_OWNER" \
  'sudo -n /usr/bin/cat -- /etc/rio-kolam/private-registration/operator-token') || exit 1
[[ "$OPERATOR_TOKEN" =~ ^[A-Za-z0-9_-]{42}[AEIMQUYcgkosw048]$ ]] || exit 1
trap 'unset OPERATOR_TOKEN' EXIT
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

## Proposed private S3 photo upload and website form integration

**Private backend implementation approved.** A cloud test and the controlled website integration have their own approval gates. The operator verifies synthetic participant details and image metadata in pgAdmin and the corresponding objects in the AWS S3 console. Public submissions remain disabled. The participant preview page, admin dashboard, OTP, judging, AI ranking and certificates are outside this demonstration.

1. **Private test contract.** Use one approved synthetic `OPEN` round with nonoverlapping dates. Its window defines the week. Use the existing submissions and image metadata schema without migrations. Every entry requires one Kolam and one verification image. The development limits are 5 MiB and 16 megapixels per file, an 11 MiB multipart request, and single-image JPEG or PNG. The backend checks MIME against bytes, decodes each input, and re-encodes it before storage so image metadata and extra input bytes are discarded.
2. **Storage and IAM.** The SDK explicitly uses IMDSv2 for the EC2 instance role. It pins the Sydney region, the existing `rio-kolam-submissions-dev-sydney` bucket and its approved owner account. It writes SSE-S3 objects with a SHA-256 checksum under `private-photo-tests/<round-uuid>/<submission-uuid>/`. Object keys carry no names, phone numbers or original filenames. The role needs `s3:GetBucketVersioning` on the bucket and `s3:PutObject`, `s3:GetObject` (includes HEAD) and `s3:DeleteObject` on `private-photo-tests/*` only for this feature. Leave the existing bucket, ownership, encryption and Block Public Access settings in place. [AWS credential providers](https://docs.aws.amazon.com/sdk-for-javascript/v3/developer-guide/setting-credentials-node.html) · [S3 Block Public Access](https://docs.aws.amazon.com/AmazonS3/latest/userguide/access-control-block-public-access.html)
3. **Private upload and recovery.** The operator requests a short-lived, round- and participant-scoped grant after verified registration. The upload requires both the operator token and the grant. The server reserves one of two slots under a PostgreSQL transaction lock and durably records both object keys before S3 writes. A reservation occupies its slot until finalized or cleaned. The backend rejects another attempt to use the exact same normalized main photo under a new request ID in that round. Conditional writes use the expected checksums and permit the same idempotency key and photo pair to resume. Only both verified writes can produce a submitted entry. The isolated process retries cleanup of expired reservations by deleting the exact objects before removing their RDS manifests. A failed cleanup retains the manifest and slot. [S3 conditional writes](https://docs.aws.amazon.com/AmazonS3/latest/userguide/conditional-writes.html)
4. **Connect the existing website form in a protected test environment.** Reuse the current form, image selection controls, validation and confirmation layout. Introduce an explicitly approved private test build and use a local same-origin adapter over the restricted tunnel, or a company-approved authenticated staging ingress. The adapter holds backend operator credentials server-side. Never include them in a browser bundle or public environment variables. Enable the test form for authorized operators and approved synthetic data. Show a participant reference only after RDS registration succeeds, and photo completion only after storage verification. Preserve the ability to retry a failed photo upload without registering the participant again. *(Verified end-to-end during the approved `2026-12-03 11:55–12:55 UTC` flexible demo window; `DBA_CLEANUP_SUCCESS` confirmed and default public `frontend/out` restored.)*

### Reusable supervisor demonstration procedure

Permanent VS Code terminal scripts are available at `scripts/start-demo.ps1` and `scripts/stop-demo.ps1` so authorized operators can run and clean up 60-minute supervisor demonstrations independently without Antigravity.

```powershell
# Start a fresh 60-minute flexible demo window (http://127.0.0.1:4300/#registration)
.\scripts\start-demo.ps1

# Stop local adapter/tunnel, close EC2 temporary access, run exact-ID RDS/S3 cleanup, and restore public frontend/out
.\scripts\stop-demo.ps1
```

If your public IP changes (SSH port `22` times out), refresh the EC2 Security Group `SSH (TCP 22) -> My IP` rule in AWS Console first. If an earlier expired demo left RDS rows or round `91001`, run `.\scripts\stop-demo.ps1` before `.\scripts\start-demo.ps1`.

For future separately approved supervisor demonstrations, reuse the existing EC2 isolated release (`/opt/rio-kolam/private-registration-releases/demo-flexible-20261203`), S3 bucket, RDS schema, and `/etc/rio-kolam/private-registration/` scripts without recreating AWS resources or modifying port `4000`:

1. **Obtain explicit approval** for a bounded UTC window (e.g., 60 minutes) and confirm the operator's current source IP and SSH key (`rio-kolam-operator`).
2. **Stage EC2 window & credentials (inactive):**
   - Generate a fresh 32-byte canonical base64url token into root-owned mode-`0600` `/etc/rio-kolam/private-registration/operator-token` without printing it.
   - Update `RIO_PRIVATE_REGISTRATION_EXPIRES_AT` in `photo-window.env` (keeping `RIO_PRIVATE_DEMO_FLEXIBLE_SYNTHETIC=true`), `from=` and `expiry-time=` in `photo-operator.keys`, and `ExecStartPre` / `RuntimeMaxSec` in `rio-kolam-private-photo.service`.
   - Install `/etc/ssh/rio-kolam-photo-operator.keys`, `/etc/ssh/sshd_config.d/90-rio-kolam-photo.conf`, validate with `sshd -t`, reload `ssh`, install the systemd unit, and arm `systemd-run --unit=rio-demo-window-close --on-calendar='<approved-end-UTC>' /bin/bash /etc/rio-kolam/private-registration/photo-window-close.sh`.
3. **Run masked DBA setup & start EC2 port `4001`:**
   - Update `OPENS_AT`/`CLOSES_AT` in `/etc/rio-kolam/private-registration/dba-setup.py`, then run it over SSH as `rio_admin` (masked prompt). It runs the `BEGIN READ ONLY` preflight (`0` rows across all four tables, no leftover role), creates `rio_private_photo_test` with minimum column grants, syncs a random password to `db-password`, enables `LOGIN VALID UNTIL '<approved-end-UTC>'`, and inserts `OPEN` round `91001`.
   - Start `rio-kolam-private-photo.service` on EC2 and poll `ss -ltn` until `127.0.0.1:4001` is listening (confirming `127.0.0.1:4000` remains untouched).
4. **Open restricted tunnel, build private test export & start local adapter:**
   - On the operator workstation, open `ssh -N -o IdentitiesOnly=yes -o ExitOnForwardFailure=yes -o StrictHostKeyChecking=yes -i <operator-key> -L 127.0.0.1:4401:127.0.0.1:4001 rio-kolam-operator@<ec2-host>`.
   - Build `frontend/` with `NEXT_PUBLIC_ENABLE_PRIVATE_TEST_FORM=true` (keep `NEXT_PUBLIC_ENABLE_LOCAL_REGISTRATION` unset).
   - Start `backend/dist/private-website-adapter.js` on `127.0.0.1:4300` with `ENABLE_PRIVATE_WEBSITE_ADAPTER=true`, `RIO_PRIVATE_API_BASE_URL=http://127.0.0.1:4401`, `RIO_PRIVATE_API_ORIGIN=http://127.0.0.1:4401`, and the operator token held in process memory only.
5. **Run manual demonstration & verify:**
   - Submit varied fictional participant details (WhatsApp in `+12025550100–+12025550199`) and two JPEG/PNG photos (`<= 5 MB` each) at `http://127.0.0.1:4300/#registration`.
   - Verify participant, submission, and image metadata rows in pgAdmin (via SSH tunnel + `sslmode=verify-full` + Sydney CA bundle) and both AES-256 objects in the S3 console under `private-photo-tests/6a240d77-418f-42ea-a161-69cb4ee08011/`.
6. **Mandatory post-demo teardown:**
   - Stop the local adapter and SSH tunnel; run `photo-window-close.sh` and stop `rio-demo-window-close.timer` on EC2.
   - Run `/etc/rio-kolam/private-registration/dba-cleanup.py` (masked `rio_admin` prompt) to delete exact S3 object keys first, delete exact RDS rows by ID in a transaction, revoke/drop `rio_private_photo_test`, and assert `0|0|0|0|t`.
   - Rebuild `frontend/` with default flags (`NEXT_PUBLIC_ENABLE_PRIVATE_TEST_FORM` unset) so `frontend/out` has public submissions disabled, and verify port `4000` `/api/health`, `/api/ready`, and `POST /api/registrations` (`404`).
5. **Verify and clean up.** Exercise a valid two-photo flow, forged signature and oversized image rejection, unauthorized requests, simultaneous third-entry denial, partial upload failure and safe retry. Verify the RDS row and matching object keys, kind, content type, size and encryption through pgAdmin and the S3 console. Confirm anonymous access fails. Stop new test requests early enough to reconcile any remaining two-minute reservations before closing the private process. On an interrupted run, preserve the RDS manifests and reconcile exact object keys in a separately authorized recovery session before removing credentials or test rows. Remove only the exact test objects and synthetic rows, then revoke the role and test gate and close the tunnel. Public integration still requires separate approval.

### Cloud acceptance prerequisites

**Bucket owner action.** On 2026-12-03 the EC2 instance role `rio-kolam-ec2-role` was verified through IMDSv2 and STS. Versioning and Block Public Access queries both returned `AccessDenied`. In AWS IAM, open **Roles → rio-kolam-ec2-role → Add permissions → Create inline policy → JSON** and save the following as `rio-kolam-sydney-versioning-read`. Preserve existing permissions.

```json
{
  "Version": "2012-10-17",
  "Statement": [{
    "Sid": "ReadSydneyDevelopmentBucketVersioning",
    "Effect": "Allow",
    "Action": "s3:GetBucketVersioning",
    "Resource": "arn:aws:s3:::rio-kolam-submissions-dev-sydney"
  }]
}
```

In S3, open `rio-kolam-submissions-dev-sydney` in Sydney. On **Permissions**, confirm all four bucket-level Block Public Access flags are enabled. On **Properties**, confirm Bucket Versioning is **Disabled**. The EC2 versioning check must then succeed with no `Status` field. An `Enabled` or `Suspended` status blocks this test because deleting the current object would not guarantee erasure. Confirm the existing role's `PutObject`, `GetObject` and `DeleteObject` permissions cover the `private-photo-tests/` prefix. Bucket-owner access covers the Block Public Access check. The new instance-role statement only grants versioning read. [S3 IAM actions](https://docs.aws.amazon.com/service-authorization/latest/reference/list_s3.html) · [Versioning API](https://docs.aws.amazon.com/AmazonS3/latest/API/API_GetBucketVersioning.html)

**Completed owner and EC2 checks.** The owner installed the scoped `rio-kolam-s3-versioning-check` inline policy and confirmed all bucket-level public access blocks, disabled versioning, SSE-S3 and the existing object permissions. An EC2 probe using the instance role and expected bucket owner retrieved the absent versioning status, wrote a generated PNG with a checksum, verified `AES256`, HEAD and exact GET bytes, and confirmed anonymous HEAD was denied while the object existed. `DeleteObject` succeeded for the exact probe key. The post-delete HEAD received HTTP 403 because the probe role could not independently verify key absence. The owner can verify the key listed in the development log from the S3 console. [S3 HEAD permissions and missing objects](https://docs.aws.amazon.com/AmazonS3/latest/API/API_HeadObject.html)

**Staged candidate.** The 23-file source archive at `/home/ubuntu/rio-private-photo-stage.1tqK42mS/rio-private-photo-candidate.tar.gz` on EC2 was verified against SHA-256 `684e11b6716c84046c9a6ac004db78a4955868990a029a37d4cdd668b147bd56`. The directory is mode 0700 and the archive is mode 0600. The archive contains the backend source, tests and lockfile without live environment files or generated outputs. The EC2 build passed Node.js 24.23.0 validation and the disposable PostgreSQL suite passed locally. Use the verified candidate as the input for a separate root-owned private release after approval. The active release pointer and port 4000 service were untouched during staging.

The candidate is installed in a separate checksum-named root-owned directory under `/opt/rio-kolam/private-registration-releases`. The service account can import the compiled entry point without starting it. The regional CA and staged isolated unit passed validation. The previous release pointer and live backend were untouched. Seven generated color-tile PNGs and a mode-0600 DBA preflight script are in the protected EC2 staging directory.

**DBA preflight.** Reserve synthetic round number `91001` and UUID `6a240d77-418f-42ea-a161-69cb4ee08011` for this candidate, subject to a collision check. In the approved `rio_admin` PostgreSQL session using `sslmode=verify-full` and the regional CA, substitute the two reserved normalized fictional numbers below. Use this preflight with an empty synthetic development data set. No actual participant values are returned.

```sql
BEGIN READ ONLY;
SELECT current_database() AS database_name, current_user AS dba_role,
       (SELECT ssl FROM pg_stat_ssl WHERE pid = pg_backend_pid()) AS tls,
       (SELECT count(*) FROM public.participants) AS participants,
       (SELECT count(*) FROM public.rounds) AS rounds,
       (SELECT count(*) FROM public.submissions) AS submissions,
       (SELECT count(*) FROM public.submission_images) AS images,
       (SELECT count(*) FROM public.participants
         WHERE whatsapp IN ('<normalized-fictional-number-1>', '<normalized-fictional-number-2>')) AS fixture_collisions,
       (SELECT count(*) FROM public.rounds
         WHERE number = 91001 OR id = '6a240d77-418f-42ea-a161-69cb4ee08011') AS round_collisions,
       NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'rio_private_photo_test' AND rolcanlogin) AS photo_login_disabled;
ROLLBACK;
```

The owner authenticated in a masked `rio_admin` session and the read-only preflight returned the expected database and role, TLS true, zero rows in all four application tables, zero fixture and round collisions, no photo role and login disabled. The owner confirmed the 2026-12-03 09:00–09:30 UTC window (14:30–15:00 IST), temporary DBA activation and scoped cleanup. Start only after restricted operator access and credential checks pass. Agree a fresh window if the checks arrive too late for the approved deadlines. Keep the temporary role `NOLOGIN` until the approved start, with a fresh masked credential unrelated to earlier tests. Prepare it without elevated privileges or role memberships. The photo role needs DELETE on the two entry tables for automatic recovery. Keep it separate from `rio_runtime`, the migration ledger and administrative round writes.

The 09:00 window closed early after its 09:15 activation cutoff. The service password file remained empty and DBA activation was not observed. The photo service did not start. The EC2 runner revoked the restricted key, removed the temporary SSH and systemd configuration, cleared its credentials and verified both the private listener and operator tunnel were closed. The port 4000 service remained on PID 12827. The next proposed slot is **09:45–10:15 UTC (15:15–15:45 IST)** on December 3, subject to fresh confirmation and a final DBA state check. Reissue all dated scripts, operator access and credential deadlines together if a new slot is accepted.

The owner approved the fresh **10:10–10:40 UTC (15:40–16:10 IST)** window on December 3 after the repeat TLS-verified read-only preflight confirmed zero application rows, collisions and no temporary photo role. The masked DBA controller created the minimum-grant role as `NOLOGIN` with an expired deadline and configured its random password through PostgreSQL's native masked password command. It sent the same value directly to the mode-0600 root-owned EC2 service credential file without putting it in shell arguments or terminal output. The controller verifies the role remains disabled until the newly authenticated source-restricted SSH tunnel and teardown timer are ready. The activation cutoff is 10:25 UTC. The isolated token, SSH key and RDS login deadlines expire at 10:40 UTC.

**Cloud test and teardown completed around 10:15 UTC.** Both synthetic pairs persisted to RDS and matching S3 objects. The third valid pair returned HTTP 409, the original retry kept its public reference, and invalid or incomplete uploads were rejected. Recovery removed the expired reservation and both image manifests after its partial S3 upload. Scoped teardown deleted the four finalized keys, restored zero RDS rows, removed the photo role and closed the private service and SSH tunnel. The EC2 role returned HTTP 403 after deletion. For an independent owner check, the live test prefix is `private-photo-tests/6a240d77-418f-42ea-a161-69cb4ee08011/`. The earlier S3 permission probe used a separate exact key recorded in [[21-Development-Log]]. Port 4000 remained active and ready on PID 12827. See [[14-Testing-Plan]] for acceptance results. The controlled website form is pending separate approval.

```sql
CREATE ROLE rio_private_photo_test NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE
  NOINHERIT NOREPLICATION NOBYPASSRLS CONNECTION LIMIT 4;
```

At the approved start, the DBA sets the exact UTC expiry with `ALTER ROLE rio_private_photo_test VALID UNTIL '<approved-end-UTC>'`, uses masked `\password rio_private_photo_test` for secure password entry and uses `ALTER ROLE rio_private_photo_test LOGIN` only after the restricted tunnel and scheduled teardown are verified. Use the approved start and end for the round and set all three deadlines for SSH, the systemd credential-backed token and PostgreSQL to the same approved end. Insert the approved synthetic round only after the DBA reruns the collision check. Use the existing schema and migration.

```sql
INSERT INTO public.rounds (id, number, opens_at, closes_at, status, updated_at)
VALUES ('6a240d77-418f-42ea-a161-69cb4ee08011', 91001,
        '<approved-start-UTC>'::timestamptz, '<approved-end-UTC>'::timestamptz, 'OPEN', now());
```
- Run the following grant template through the authorized DBA only after the test role exists and its use is approved. The initial migration stays unchanged. Set `ENABLE_PRIVATE_RDS_REGISTRATION=true` and `ENABLE_PRIVATE_S3_UPLOADS=true` only on the isolated service during the approved window. In the private unit, replace the earlier `RIO_PRIVATE_RDS_PASSWORD_FILE` mapping with `RIO_PRIVATE_PHOTO_RDS_PASSWORD_FILE=%d/db-password` pointing to the newly loaded photo credential. Set `RIO_PRIVATE_PHOTO_ROUND_ID` to the pinned round UUID and `RIO_PRIVATE_PHOTO_BUCKET_OWNER` to the approved owner account. Keep the local registration secret and the previous private registration test password out of this service.

```sql
GRANT CONNECT ON DATABASE rio_kolam TO rio_private_photo_test;
GRANT USAGE ON SCHEMA public TO rio_private_photo_test;
GRANT SELECT (id, public_id, whatsapp, name, relation_name, age, email, locality, address),
      INSERT (id, public_id, whatsapp, name, relation_name, age, email, locality, address, consent_at, created_at, updated_at)
  ON public.participants TO rio_private_photo_test;
GRANT SELECT (id, status, opens_at, closes_at) ON public.rounds TO rio_private_photo_test;
GRANT SELECT (id, public_id, participant_id, round_id, slot, status, reservation_expires_at),
      INSERT (id, public_id, participant_id, round_id, slot, status, reservation_expires_at, created_at, updated_at),
      UPDATE (status, reservation_expires_at, submitted_at, updated_at), DELETE
  ON public.submissions TO rio_private_photo_test;
GRANT SELECT (id, submission_id, kind, object_key, content_type, size_bytes),
      INSERT (id, submission_id, kind, object_key, content_type, size_bytes, created_at, updated_at), DELETE
  ON public.submission_images TO rio_private_photo_test;
```

### Cloud test and teardown order

1. After approval, verify the staged Linux build, install the isolated release and set the private unit's protected configuration. Use the existing service identity, regional RDS CA, credential files and restricted SSH forwarding to `127.0.0.1:4001`. Enable both private flags for the window and verify `127.0.0.1:4000` is still on the baseline PID. Bring up the private unit only after the temporary role and round are ready.
2. Use the two fictional participant fixtures and generated color-tile JPEGs or PNGs. Confirm unauthorized requests are rejected, then accept two distinct two-photo submissions from one fixture. Retry the first request with the same idempotency key and expect the original reference and HTTP 200. Send a fresh valid pair for a third attempt in the same round and expect HTTP 409 `WEEKLY_LIMIT_REACHED`. Submit a missing or invalid photo and confirm neither store gains a row or object. Read back the four objects from the successful attempts, checking each exact key, image kind, byte size and MIME type against `submission_images`, with `SUBMITTED` status and slots 1 and 2 in `submissions`. Verify SSE-S3 and denied anonymous reads.
3. Use the second fixture to exercise recovery. Under the approved window, prepare a synthetic expired `RESERVED` submission with two exact keys and one real sample object under that reservation. Prepare and verify it before starting the cleanup worker, or stop only the private unit while preparing this fixture to avoid a race. Start or resume the private worker and verify it deletes the staged S3 object, removes both manifests and releases the slot. Confirm the missing objects from the bucket owner's view if the role cannot distinguish a denied HEAD from a missing object. The local fault-injection test separately covers a failed delete and successful retry.
4. Stop new attempts by minute 20 and leave time for reconciliation and teardown. Close the tunnel, stop the private unit, clear both flags and disable role login. From the exact DBA manifest, remove and confirm absence of each test S3 object before deleting the corresponding image and submission records. Remove only the matching synthetic participants and round after foreign keys are clear. Verify zero remaining records and objects for the scoped run, revoke the test grants, retire the role and restricted SSH access, and clear the test credentials. If storage cleanup fails, leave the manifest for authorized recovery and keep the temporary login and private unit off. Verify port 4001 is closed and the port 4000 service is unchanged.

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

## Phase 05 isolated admin integration — local run and Sydney review gate

The admin frontend stays on loopback port 3001 and sends browser requests to its own Next route. The isolated Express entry point binds to 127.0.0.1:4002 and exposes only the protected read API and admin sign-in/sign-out. It is separate from the port 4000 baseline, the port 4001 registration and photo service and the website demonstration tunnel and adapter. The browser receives neither database credentials nor the registration operator token. See [[08-API-Specification]] and [[12-Security-Requirements]].

### Local setup

Use an authorized local DBA to apply the grant template below to a dedicated local reader role in the existing local `rio_kolam` database. Use the DBA's secure password workflow to set the reader password. Store it in a protected file outside the checkout. No additional schema or migration is needed. Do not use the AWS administrator, migration role or private registration login for this service.

In PowerShell, from `backend/`, compile and provision the single account file. Create an owner-only directory first and substitute its absolute path. Use a new long password at the masked prompt. The program fails if the output file already exists.

```powershell
npm.cmd ci
npm.cmd run build
$accountFile = '<absolute-protected-directory>\admin-account.json'
$adminPassword = Read-Host 'New admin password' -AsSecureString
$adminPasswordPointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($adminPassword)
try {
  [Runtime.InteropServices.Marshal]::PtrToStringBSTR($adminPasswordPointer) |
    node .\dist\admin-auth.js '<authorized-admin-email>' $accountFile
} finally {
  [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($adminPasswordPointer)
  $adminPassword.Dispose()
}
$env:RIO_ADMIN_ACCOUNT_FILE = $accountFile
$env:RIO_ADMIN_DB_PASSWORD_FILE = '<absolute-protected-reader-password-file>'
$env:RIO_ADMIN_DB_MODE = 'local'
$env:RIO_ADMIN_DB_PORT = '5432'
$env:RIO_ADMIN_ORIGIN = 'http://127.0.0.1:3001'
npm.cmd run admin:start
```

In a separate shell from `admin/`, use `npm.cmd ci` and `npm.cmd run dev`. Open `http://127.0.0.1:3001/login`. The default proxy targets port 4002. The local database configuration deliberately returns image storage unavailable when there is no signer. The local acceptance harness injects an offline signer and intercepted image transport for actual synthetic uploads, without AWS credentials or calls.

### DBA grant template for review

Provision with LOGIN disabled until the approved start. Create the role only if unused. Use a masked DBA password workflow and a bounded `VALID UNTIL` for private cloud testing. The grant set was exercised against disposable PostgreSQL using the existing Prisma schema.

```sql
CREATE ROLE rio_admin_reader NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE
  NOINHERIT NOREPLICATION NOBYPASSRLS CONNECTION LIMIT 4;
GRANT CONNECT ON DATABASE rio_kolam TO rio_admin_reader;
GRANT USAGE ON SCHEMA public TO rio_admin_reader;
GRANT SELECT (id, public_id, name, relation_name, age, whatsapp, email, locality, address, created_at, consent_at)
  ON public.participants TO rio_admin_reader;
GRANT SELECT (id, number, opens_at, closes_at, status) ON public.rounds TO rio_admin_reader;
GRANT SELECT (id, public_id, participant_id, round_id, slot, submitted_at, status)
  ON public.submissions TO rio_admin_reader;
GRANT SELECT (id, submission_id, kind, object_key, content_type)
  ON public.submission_images TO rio_admin_reader;
```

Have the DBA verify effective column access, role memberships, inherited PUBLIC permissions, schema CREATE denial and denial of writes and migration ledger access. The application also starts read-only PostgreSQL transactions. The account verifier and session management need no extra tables. Review grants in the approved session before activating the temporary reader.

### Stage E review and acceptance order

1. Approve a checksummed isolated admin release, the exact UTC window, synthetic-only database and fixtures, the rehearsal operator and DBA, and who owns exact-ID S3 and database cleanup. Confirm the existing registration demo procedure and retain its keys, roles and ports as separately scoped. Review the existing EC2 role's GetObject access to the demo prefix. The admin adapter signs only a validated stored entry key. The instance role is still shared with the uploader and may have wider permissions.
2. Install an independent unprivileged systemd service for `dist/admin-server.js`. Supply settings `NODE_ENV=production`, `RIO_RDS_STAGE=sydney-development`, `RIO_ADMIN_DB_MODE=sydney-development`, `RIO_RDS_HOST`, `RIO_RDS_CA_FILE`, `RIO_ADMIN_ORIGIN` and `RIO_ADMIN_BUCKET_OWNER`. Use distinct protected `LoadCredential` files referenced by `RIO_ADMIN_ACCOUNT_FILE` and `RIO_ADMIN_DB_PASSWORD_FILE`. Use the AWS regional CA and verified TLS hostname. Scope service runtime and access to the approved window. The existing port 4000 service remains unchanged.
3. Use a separately authorized SSH identity and forwarding restriction for `127.0.0.1:4002`, with an expiry and local forward `127.0.0.1:4402:127.0.0.1:4002`. Keep public ports closed and the registration operator tunnel on its current destination. Start the local Next admin with `RIO_ADMIN_UPSTREAM_PORT=4402`. Use a browser hostname distinct from the local registration adapter to isolate host-scoped cookies. For a loopback-only demo use `http://localhost:3001` with the matching exact backend Origin. For any shared ingress use an approved private HTTPS origin and Secure cookies.
4. Check the baseline ports, deny unauthenticated data and photo requests, and record initial counts in the admin. For each of two fictional participants, submit the existing form and both photos. Capture the returned participant and submission references in protected test evidence. Confirm the completed rows via TLS-verified DBA access and private S3 objects via their exact keys. Log into the admin, refresh and match counts, participant/profile fields, submission reference, round and both images. Recheck expiry by renewing an authenticated image fetch. Check unauthenticated requests after logout without preserving bearer links in logs.
5. Stop the admin and registration test services, close the separate tunnels, revoke temporary logins and sessions, delete only the approved exact S3 keys and synthetic rows, reconcile manifests, and remove temporary credentials. Verify a clean DBA scope and the baseline service unchanged. Publish neither screenshots with personal details nor signed links.

Potential blockers include DBA access, the unavailable reader role, a mismatched RDS CA or hostname, SSH forwarding authorization, approved origin mismatch and missing scoped S3 GetObject capability. Cloud changes, release deployment, a test window and destructive cleanup require explicit approval. Public registration stays disabled.

### Stage E operator sequence and script review

The user approved a fresh 60-minute private Sydney demonstration on December 4. Use the following two private paths with independent SSH restrictions. The registration website stays on `http://127.0.0.1:4300/#registration` using local tunnel port 4401 to EC2 loopback 4001. The admin uses `http://localhost:3001/login` using local tunnel port 4402 to EC2 loopback 4002. The distinct browser hostname keeps the admin session cookie separate from the registration adapter. Port 4000 remains the baseline.

An isolated root-owned release and separate admin service and restricted SSH accounts were staged. Linux Prisma validation and production build passed. EC2 reported 26 tests passed and two PostgreSQL integration groups skipped. The local disposable suite had already passed 30 tests. The isolated admin archive SHA-256 is `b14056adabfae23530a3a3d7defb21a1cb52a1abc14347e86e3c03e219301b17`.

**Preparation prompts.** The masked DBA coordinator verifies TLS and the demo scope, then prepares the reader in `NOLOGIN` state with an expired password deadline and places its generated password into protected EC2 storage. The separate account command prompts for a new temporary web admin password twice, then creates a root-owned verifier for `stage-e-admin@example.invalid`. The operator uses that chosen password only on the local admin login page. The registration start script separately asks for the masked `rio_admin` password. Each tunnel may prompt for the existing SSH operator key's passphrase. The database reader password and the registration operator token are handled by the launchers.

After preparation and clearance to start, run this in a VS Code PowerShell terminal. This action starts the 60-minute clock. Keep its restricted registration tunnel open.

```powershell
Set-Location E:\RIOproject
.\scripts\start-demo.ps1 -DurationMinutes 60
```

After the registration adapter and tunnel are ready, run the admin companion in a second VS Code PowerShell terminal. It uses a separate forwarding account and SSH alias, checks the authenticated source before enabling the reader, and takes the absolute cutoff from the active registration window. Its timer revokes only admin access. It never deletes participant rows or S3 objects.

```powershell
$stage = Join-Path $env:LOCALAPPDATA 'RIOproject\private-releases\20261204-admin-stage-e-b3d11bc8'
& (Join-Path $stage 'Start-StageEAdmin.ps1')
```

If the local admin frontend has been stopped, in a separate terminal run `Set-Location E:\RIOproject\admin`, set `$env:RIO_ADMIN_UPSTREAM_PORT = '4402'`, then run `npm.cmd run start`. Use the localhost login URL. Verify an unsigned request from PowerShell with `curl.exe -s -o NUL -w "%{http_code}" http://localhost:3001/api/admin/participants`. After a successful upload use the returned submission reference in `http://localhost:3001/api/admin/submissions/<submission-id>/images/MAIN` and check an unauthenticated request returns 401. Repeat for verification if needed. Never copy issued signed URLs into docs or chat.

**Inspection hold.** Save the two public references from the website confirmation in protected operator evidence. Confirm the dashboard, participants view, gallery round and both images. Verify matching RDS records by exact references. The deadline revokes access without deleting submitted rows. Run exact-ID cleanup only after the user confirms inspection is complete. Restore the default disabled public export after cleanup. No scoring, AI detection or winner publication is approved.

**Existing script review.** The registration scripts can run beside the separate admin companion when registration starts first and the paths use separate ports and SSH identities. The existing start and stop scripts use broad process name or command-line matching, do not reserve admin ports, and couple the normal stop command with data deletion and a frontend rebuild. The older remote cleanup helper derives participant IDs with a fallback based on fictional phone range and creation time. For combined runs, propose a shared run manifest with exact process IDs and addresses, a common absolute expiry, a dedicated access-only close action, and a separate exact-ID cleanup action requiring owner confirmation and an independently verified manifest. Neither existing script was edited. Do not call `stop-demo.ps1` with data cleanup enabled before the confirmation.

The Stage E window was **06:32:07–07:32:07 UTC (12:02:07–13:02:07 IST)** on December 4. The RDS reader authenticated with verified TLS and read-only transactions. EC2 systemd exposes credentials with mode 0440 on this host, so the isolated service copies only the admin verifier into its mode-0700 systemd runtime directory with mode 0600. Systemd removes that runtime directory when the isolated service stops. The original password-hash file checks remain in place. Anonymous participant and image endpoints returned HTTP 401 through both the EC2 service and the local proxy.

After the manual upload, the operator can verify the exact two public references securely through the scoped EC2 helper while the admin API is active. Substitute the fictional references from the registration confirmation. The helper checks the RDS relationship and the two exact private S3 objects without returning a signed URL, object key or personal information.

```powershell
$ownerKey = if ($env:RIO_DEMO_ADMIN_KEY) { $env:RIO_DEMO_ADMIN_KEY } else { Join-Path $env:USERPROFILE 'Downloads\rio-backend-key.pem' }
$ec2 = 'ec2-13-239-85-156.ap-southeast-2.compute.amazonaws.com'
ssh -o StrictHostKeyChecking=yes -o IdentitiesOnly=yes -i $ownerKey "ubuntu@$ec2" 'sudo -n /bin/bash /etc/rio-kolam/admin-demo/verify-entry.sh <participant-id> <submission-id>'
```

Replace both angle-bracket placeholders before running. To provision the temporary web verifier from a VS Code terminal before a future approved run, use the same `$ownerKey` and `$ec2` with `ssh -tt -o StrictHostKeyChecking=yes -o IdentitiesOnly=yes -i $ownerKey "ubuntu@$ec2" 'sudo -n /bin/bash /etc/rio-kolam/admin-demo/create-account.sh'`. It asks for the new temporary password twice at masked prompts.


## 2026-12-04 — Manual private members demo

The earlier Stage E window closed at 07:32:07 UTC. Read-only EC2 inspection later confirmed the baseline service active at PID 12827, listening on 127.0.0.1:4000 only. Neither demo backend was listening. The instance role's bucket versioning query returned no enabled status. The separate Block Public Access read was denied by IAM. The bucket owner's earlier console confirmation still applies as the last verified setting. The password-reset completion and authenticated AWS admin inspection were not verified. Preserve the earlier inspection records and images until the owner explicitly authorizes exact-ID cleanup.

### Prepare the isolated AWS release

1. Review a checksummed release containing the rebuilt backend. Keep the current port 4000 release and unit untouched. Prepare separate disabled `rio-kolam-members-photo.service` and `rio-kolam-members-admin.service` units using the previous Stage E systemd and TLS templates. Use unprivileged accounts, `/usr/bin/node`, root-managed Sydney RDS CA and protected systemd credentials. The new units remain manually started and stopped. They do not use the previous timer or the expired release verifier.
2. Through the existing masked and TLS-verified DBA session, check for collisions with rounds numbered 1–3 and the selected fictional mobiles. Preserve historical data. Use three new synthetic round IDs only when the numbers are available or an existing approved competition schedule can be reused safely. Enter the intended Asia/Kolkata boundaries as timestamps with explicit `+05:30` offsets. Verify the resulting UTC instants and absence of overlapping open rounds. Leave production dates pending confirmation. Set the photo service's `RIO_PRIVATE_DEMO_DYNAMIC_ROUNDS=true`, `RIO_PRIVATE_DEMO_ROUND_IDS=<week1-uuid>,<week2-uuid>,<week3-uuid>`, `RIO_PRIVATE_DEMO_MANUAL_LIFECYCLE=true`, and `RIO_PRIVATE_DEMO_FLEXIBLE_SYNTHETIC=true` with the existing independent private registration and S3 flags. Omit the legacy pinned photo-round ID and absolute application deadline in this specific profile.
3. Reuse the existing DBA role grant templates. Add only the extra round column needed by the resolver after approval: `GRANT SELECT (number) ON public.rounds TO rio_private_photo_test;`. Do this only if the role exists and the other privileges have been verified. Preserve the database credential validity controls and use protected DBA rotation if continued access is needed. The existing `rio_admin_reader` grant template already includes the required columns. Keep both roles NOLOGIN until the owner approves activation of this release. Reuse the private S3 development bucket and EC2 IAM role.
4. Use a new masked temporary admin password as described below. Keep a stable protected registration operator credential for each approved demo run so returning codes remain valid during that run. Use a separately restricted SSH account and approved source with only loopback destinations `127.0.0.1:4001` and `127.0.0.1:4002` in its forwarding policy, key-only authentication and no session, agent, X11 or remote forwarding. Do not relax the source filter. Set `RIO_ADMIN_ORIGIN=http://localhost:3001` for the private local bridge, or the exact approved separate HTTPS admin origin at cutover. Keep admin sessions, rate limits, 10-minute upload grants and 60-second image URLs.
5. After approval, start just the two new private units and verify both bind exclusively to loopback and the baseline remains unchanged.

```bash
sudo systemctl start rio-kolam-members-photo.service rio-kolam-members-admin.service
sudo systemctl is-active rio-kolam-members-photo.service rio-kolam-members-admin.service rio-kolam-backend.service
ss -H -ltn '( sport = :4000 or sport = :4001 or sport = :4002 )'
```

### Exact local build and launch commands

Use PowerShell 7 in VS Code. The new opt-in private export writes to ignored `frontend/out-private`. The normal export remains under `frontend/out` with registration disabled.

```powershell
Set-Location E:\RIOproject\frontend
$env:NEXT_PUBLIC_ENABLE_PRIVATE_TEST_FORM = 'true'
$env:RIO_ISOLATE_PRIVATE_WEBSITE_EXPORT = 'true'
Remove-Item Env:NEXT_PUBLIC_ENABLE_LOCAL_REGISTRATION -ErrorAction SilentlyContinue
try {
    npm.cmd run build
    if ($LASTEXITCODE) { throw 'Private export failed.' }
} finally {
    Remove-Item Env:NEXT_PUBLIC_ENABLE_PRIVATE_TEST_FORM,Env:RIO_ISOLATE_PRIVATE_WEBSITE_EXPORT -ErrorAction SilentlyContinue
}
Set-Location E:\RIOproject\backend
npm.cmd run build
if ($LASTEXITCODE) { throw 'Backend build failed.' }
Set-Location E:\RIOproject\admin
npm.cmd run build
if ($LASTEXITCODE) { throw 'Admin build failed.' }
Set-Location E:\RIOproject
pwsh -NoProfile -File .\scripts\members-demo.ps1 Start -StaticDirectory 'E:\RIOproject\frontend\out-private' -TunnelTarget '<restricted-user>@<verified-ec2-host>' -TunnelKey '<absolute-restricted-private-key-path>' -OwnerTarget '<authorized-owner>@<verified-ec2-host>' -OwnerKey '<absolute-owner-private-key-path>'
```

The private registration URL is `http://127.0.0.1:4300/#registration` and the private admin URL is `http://localhost:3001/login` for the operator computer only. Use an authorized loaded SSH identity if the key needs a passphrase. The launcher refuses existing listeners or a missing required build. It captures the protected operator token via SSH and supplies it only to the adapter process. For approved external access, pass `-RegistrationOrigin 'https://<approved-registration-host>'` and configure the exact admin HTTPS origin in the admin service. Use distinct HTTPS hostnames to isolate the admin cookie.

The earlier masked account procedure still applies from the authorized VS Code terminal if the prepared helper and protected verifier path are verified for the new release. Invoke only after the current lockout has cleared and the scope is confirmed. Enter the chosen password twice in the terminal. Use it on the approved admin origin with the account email configured by the operator. Never pass the password as a command argument or copy it into chat.

```powershell
ssh -tt -o StrictHostKeyChecking=yes -o IdentitiesOnly=yes -i '<absolute-owner-private-key-path>' '<authorized-owner>@<verified-ec2-host>' 'sudo -n /bin/bash /etc/rio-kolam/admin-demo/create-account.sh'
```

### Manual stop without data cleanup

Stop only the local processes owned by the launcher, then the two isolated cloud units. Close the approved HTTPS relay and have the owner revoke the temporary database and forwarding access. Retain all completed submissions and photos. Data cleanup is a separate exact-ID operation with explicit approval.

```powershell
Set-Location E:\RIOproject
pwsh -NoProfile -File .\scripts\members-demo.ps1 Stop
ssh -t -o StrictHostKeyChecking=yes -o IdentitiesOnly=yes -i '<absolute-owner-private-key-path>' '<authorized-owner>@<verified-ec2-host>' 'sudo systemctl stop rio-kolam-members-photo.service rio-kolam-members-admin.service'
```

### Shared HTTPS access recommendation

First check for an approved GitHub organization restricted exclusively to the named testers. Microsoft Dev Tunnels can issue two provider-hosted HTTPS URLs for the authenticated website and admin ports and opens only outbound relay connections. Its standard CLI audience controls grant access to the whole selected GitHub organization or Entra tenant. Use an organization only if every member is an authorized tester. Do not enable anonymous access, share connect bearer tokens, or enable request/body inspection. If there is no approved narrowly scoped organization, Tailscale Serve can grant only named tester identities on a company-approved tailnet without a public gateway. Confirm company plan eligibility before adopting it. Use Serve with access rules for the two HTTPS listeners, never Funnel. Verify signed-out denial, signed-in access from the supervisor's computer, cross-origin rejection, and anonymous admin/image denial before sharing URLs. The repo currently has no approved ingress or verified remote links.

References: [Microsoft CLI and access settings](https://learn.microsoft.com/azure/developer/dev-tunnels/cli-commands), [Microsoft tunnel security](https://learn.microsoft.com/azure/developer/dev-tunnels/security), [Tailscale Serve access](https://tailscale.com/docs/features/tailscale-serve), [Tailscale plans](https://tailscale.com/pricing).


## 2026-12-04 — Laptop-only demonstration supersedes shared ingress

Use `http://127.0.0.1:4300/#registration` and `http://localhost:3001/login`. The shared HTTPS recommendation above is historical and expressly outside the current scope. The supervisor demonstration takes place directly on the operator's laptop. Both sites use the existing EC2 owner route and a separately restricted operator tunnel. The isolated units have no fixed systemd runtime timer, and access credentials retain their separate protections. Use the current private release only, and preserve all completed records and objects when stopping it.


### Laptop-only start and stop commands for the restored release

The live preparation uses `/etc/rio-kolam/members-demo`, `rio-kolam-members-photo.service` on EC2 loopback 4001, and `rio-kolam-members-admin.service` on EC2 loopback 4002. Both systemd units report `RuntimeMaxUSec=infinity`. Database login credentials have independent 24-hour validity for this restoration. If needed, the authorized DBA renews them after verifying the two role names, the TLS session and the demo scope. The systemd services have no scheduled stop. The web admin uses `stage-e-admin@example.invalid` and the newly chosen masked password.

From the laptop, the SSH tunnel prompts for the existing encrypted operator key passphrase. Keep that PowerShell window open.

```powershell
$ec2 = 'ec2-13-239-85-156.ap-southeast-2.compute.amazonaws.com'
$operatorKey = Join-Path $env:USERPROFILE '.ssh\rio-kolam-operator'
ssh.exe -F none -N -T -o IdentitiesOnly=yes -o ExitOnForwardFailure=yes -o StrictHostKeyChecking=yes -o ServerAliveInterval=30 -i $operatorKey -L '127.0.0.1:4401:127.0.0.1:4001' -L '127.0.0.1:4402:127.0.0.1:4002' "rio-kolam-operator@$ec2"
```

If the EC2 units are already active, launch only the two local apps. Otherwise start the isolated units first using the authorized owner key. Verify the SSH source is still the enrolled operator address before starting remotely after a network change.

```powershell
Set-Location E:\RIOproject
$ec2 = 'ec2-13-239-85-156.ap-southeast-2.compute.amazonaws.com'
$ownerKey = Join-Path $env:USERPROFILE 'Downloads\rio-backend-key.pem'
$operatorKey = Join-Path $env:USERPROFILE '.ssh\rio-kolam-operator'
ssh.exe -o StrictHostKeyChecking=yes -o IdentitiesOnly=yes -i $ownerKey "ubuntu@$ec2" 'sudo -n /bin/bash /etc/rio-kolam/members-demo/start.sh'
pwsh -NoProfile -File .\scripts\members-demo.ps1 Start -StaticDirectory 'E:\RIOproject\frontend\out-private' -TunnelTarget "rio-kolam-operator@$ec2" -TunnelKey $operatorKey -OwnerTarget "ubuntu@$ec2" -OwnerKey $ownerKey -UseExistingTunnel
```

When the demonstration is done, the local Stop command closes its owned processes and the adopted SSH tunnel. The remote command stops only the two members units and removes only this demo's SSH enrollment. Keep the protected verifier and existing competition records and objects. Ask the DBA to revoke the two demo logins with `ALTER ROLE rio_private_photo_test NOLOGIN;` and `ALTER ROLE rio_admin_reader NOLOGIN;` through the existing masked TLS session when ending access entirely.

```powershell
Set-Location E:\RIOproject
pwsh -NoProfile -File .\scripts\members-demo.ps1 Stop
$ec2 = 'ec2-13-239-85-156.ap-southeast-2.compute.amazonaws.com'
$ownerKey = Join-Path $env:USERPROFILE 'Downloads\rio-backend-key.pem'
ssh.exe -o StrictHostKeyChecking=yes -o IdentitiesOnly=yes -i $ownerKey "ubuntu@$ec2" 'sudo -n systemctl stop rio-kolam-members-photo.service rio-kolam-members-admin.service && sudo -n rm -f -- /etc/ssh/sshd_config.d/95-rio-kolam-members.conf /etc/ssh/rio-kolam-members.keys && sudo -n /usr/sbin/sshd -t && sudo -n systemctl reload ssh'
```


## 2026-12-04 — Indian mobile correction deployed to the private laptop demo

The existing Sydney members photo unit uses a registration-only release override at `/etc/systemd/system/rio-kolam-members-photo.service.d/20-indian-mobiles.conf`. The override enables the Indian mobile feature solely for that unit. The local `members-demo.ps1` start configuration enables the matching adapter flag and uses the isolated `out-private` export. The earlier fictional-US test profiles remain separate. Use consented test details only and keep the participant mobile and returning code out of logs and documentation. Never rerun the historical fictional-only initialization script against records from the Indian mobile demo.

The refreshed release restarts only `rio-kolam-members-photo.service` (EC2 loopback 4001) and the local website adapter (4300). Both admin services, the restricted SSH forwards and the port 4000 baseline remain active. The existing laptop-only start/stop commands still apply. RDS schema, grants, S3 and public deployment were outside the correction.


## 2026-12-05 — Permanent Vercel admin preparation

**Implemented — Awaiting Review.** The permanent service template and HTTPS proxy support are ready for local verification. Sydney currently exposes ports 4000, 4001 and 4002 on loopback. The active admin API is the temporary members service. No HTTPS listener was found on port 443 and the permanent service is not installed. Company hostname, TLS termination and ingress approval, dedicated RDS/IAM access, masked account enrollment, live smoke testing and the user's manual Vercel deployment remain pending.

### Vercel project settings

Import `contact-igt/Rio-dec-event`. Use `feature/admin-panel` as the Production Branch, `admin` as Root Directory, Next.js as Framework Preset, Node.js 24.x, `npm ci` as install command and `npm run build` as build command. Keep the framework-managed Output Directory. Set the following for **Production only**, with Vercel's System Environment Variables enabled. Preview deployments cannot use the live proxy profile.

| Vercel variable | Value |
| --- | --- |
| `RIO_ADMIN_DEPLOYMENT` | `vercel` |
| `RIO_ADMIN_SITE_ORIGIN` | Exact approved browser HTTPS origin, including `https://` and no path or trailing slash |
| `RIO_ADMIN_UPSTREAM_ORIGIN` | Distinct approved AWS HTTPS gateway origin, including `https://` and no path, port or trailing slash |
| `RIO_ADMIN_PROXY_TOKEN` | Sensitive server-only value from the owner-approved vault, matching the EC2 `proxy-token` credential. Generate 32 random bytes and encode as 64 lowercase hex characters |

No PostgreSQL password, AWS access key, admin password or S3 credential belongs in Vercel. Never use a `NEXT_PUBLIC_` prefix. Use the verified production URL in both Vercel site origin and EC2 `RIO_ADMIN_ORIGIN`. Use the existing laptop visitor path for local development without the hosted variables. See [Vercel project settings](https://vercel.com/docs/project-configuration/project-settings), [Node.js versions](https://vercel.com/docs/functions/runtimes/node-js/node-js-versions) and [environment scopes](https://vercel.com/docs/environment-variables).

### AWS ingress requiring approval

Prefer an existing approved HTTPS gateway. If none exists, the smallest Sydney change is a dedicated DNS record pointing to the existing EC2 host, an automatically renewed publicly trusted certificate for that name, and an owner-approved reverse proxy listening on TCP 443. Use a preapproved Vercel egress allowlist when available. The proxy routes only `/api/admin/` to `http://127.0.0.1:4002`, preserves authorization, Origin, session cookies and Set-Cookie, and declines unrelated paths. Disable access logs for this upstream so queries, cookies and bearer headers do not enter logs. Keep reverse-proxy error logs free of request payloads and secrets. Verify the proxy requires valid TLS and the admin application rejects a missing, invalid or browser-supplied gateway credential before body parsing. Vercel supplies its server credential after its exact-origin check. Port 4002 stays loopback-only. RDS and S3 stay private. Approval is required before making any security group, certificate, hostname, gateway or IAM changes or incurring cost.

Minimum reverse-proxy routing shape, to be reviewed with the company before application:

```nginx
server {
    listen 443 ssl;
    server_name <approved-admin-gateway-host>;
    ssl_certificate <approved-full-chain-path>;
    ssl_certificate_key <protected-private-key-path>;

    client_max_body_size 2k;

    location ^~ /api/admin/ {
        access_log off;
        proxy_pass http://127.0.0.1:4002;
    }
    location / { return 404; }
}
```

### Durable credentials and service

Create the separate `rio_admin_live_reader` login under the existing DBA's authorization. Create with NOLOGIN until a vault-generated password is set through masked `psql` `\password rio_admin_live_reader`. Use the company rotation schedule rather than the demo's 24-hour validity. Grant CONNECT on `rio_kolam`, USAGE on `public` and exactly these column SELECTs. Verify that effective privileges exclude writes, schema CREATE, inherited elevated memberships and migration-ledger reads before enabling login.

```sql
CREATE ROLE rio_admin_live_reader NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE
  NOINHERIT NOREPLICATION NOBYPASSRLS CONNECTION LIMIT 4;
GRANT CONNECT ON DATABASE rio_kolam TO rio_admin_live_reader;
GRANT USAGE ON SCHEMA public TO rio_admin_live_reader;
GRANT SELECT (id, public_id, name, relation_name, age, whatsapp, email, locality, address, created_at, consent_at) ON public.participants TO rio_admin_live_reader;
GRANT SELECT (id, number, opens_at, closes_at, status) ON public.rounds TO rio_admin_live_reader;
GRANT SELECT (id, public_id, participant_id, round_id, slot, submitted_at, status) ON public.submissions TO rio_admin_live_reader;
GRANT SELECT (id, submission_id, kind, object_key, content_type) ON public.submission_images TO rio_admin_live_reader;
```

Prepare the same-account role `rio-kolam-admin-image-reader` with only `s3:GetObject` on `arn:aws:s3:::rio-kolam-submissions-dev-sydney/private-photo-tests/*`. Allow the existing EC2 instance role to assume only this added role and trust only that specific EC2 role. The admin obtains temporary STS credentials from IMDSv2-backed EC2 credentials. The code pins the role name, owner, region, private object prefix and 60-second signing lifetime. Keep upload permissions with the separate registration workflow. If production uploads later move to a production bucket or prefix, review that scope separately.

Stage the compiled release at a root-owned `/opt/rio-kolam/admin-current` symlink. Create root-owned `/etc/rio-kolam/admin-live` with mode 0700. Its `service.env` uses `NODE_ENV=production`, `RIO_ADMIN_DB_MODE=sydney-live`, `RIO_RDS_STAGE=sydney-development` for the existing Sydney RDS target, `RIO_RDS_HOST=<approved-existing-host>`, `RIO_RDS_CA_FILE=<trusted-Sydney-CA-path>`, `RIO_ADMIN_ORIGIN=<approved-admin-HTTPS-origin>`, `RIO_ADMIN_BUCKET_OWNER=<approved-account-id>` and `RIO_ADMIN_S3_ROLE_ARN=<approved-image-reader-role-ARN>`. The systemd template populates the credential-path variables. Keep the `account.json`, `db-password` and `proxy-token` credential files at mode 0600, owned by root. Use TLS and hostname validation for RDS. Keep application sessions on the single admin process. Sessions last 30 minutes, can be revoked on logout and require a fresh sign-in after a process restart. The account verifier survives both expiry and restart.

Use the masked account helper after approval. Substitute the operator-approved administrator email. The helper writes a verifier only to a new absolute path. For rotation write to a new mode-0600 file, confirm ownership and atomically replace the original before restarting the admin service. Rotate the RDS password through the masked DBA path and update its protected credential before restarting. Rotate the gateway secret across EC2 and Vercel together and verify revocation of the old value.

```bash
sudo bash -c 'umask 077; systemd-ask-password "New RIO admin password" | /usr/bin/node /opt/rio-kolam/admin-current/dist/admin-auth.js "<approved-email>" /etc/rio-kolam/admin-live/account.json'
sudo systemd-analyze verify /etc/systemd/system/rio-kolam-admin.service
sudo systemctl daemon-reload
sudo systemctl stop rio-kolam-members-admin.service
sudo systemctl enable --now rio-kolam-admin.service
```

Cut over only after credential and gateway approval. Check health, TLS origin, wrong proxy credential denial, wrong browser Origin rejection, Secure HttpOnly SameSite=Strict cookies, re-login after expiry, logout, dashboard, member records, submission history and authorized signed image retrieval from the manually deployed Vercel URL. Keep the registration and port 4000 services running throughout.

## 2026-12-05 — Always-available client demo on Sydney

This profile serves consented demo submissions and the read-only admin workflow. The public competition profile stays disabled. The replacement admin verifier was created using two masked entries on EC2 and its root:root ownership and mode 0600 were verified. It is staged separately from the active Stage E account. The owner keeps the approved email and password in the company vault. Login sessions retain the existing 30-minute expiry, logout and rate limit. Rotation uses a fresh verifier file, an atomic replacement and a restart of only the admin unit.

### Approval and installation sequence

1. Confirm the two Vercel project URLs, an approved API hostname, DNS and TLS ownership, TCP 443 ingress and any cost. Reuse the existing EC2 instance. Use an automatically renewed publicly trusted certificate (for example Let's Encrypt DNS-01 with a scoped DNS validation credential). Use a stable, approved address for the DNS record. Do not publish ports 4000, 4001, 4002 or 4300. Confirm the commercial Vercel plan and AWS network costs first. No additional compute, database or bucket is required for this plan. DNS/domain, public IPv4, Vercel plan/usage, AWS transfer and storage requests can carry charges. The certificate itself can be free. See [Vercel pricing](https://vercel.com/pricing), [Vercel Hobby terms](https://vercel.com/docs/plans/hobby), [AWS VPC pricing](https://aws.amazon.com/vpc/pricing/) and [Let's Encrypt DNS validation](https://letsencrypt.org/docs/challenge-types/).
2. Through the authorized DBA TLS connection, create a new `rio_demo_photo_writer` with NOLOGIN and the same restrictions and column grants as the private photo role above, plus SELECT on `rounds.number`. Confirm that it cannot delete participants, write rounds, create schema objects or read the migration ledger. Verify or provision the separate `rio_admin_live_reader` with the SELECT-only grants above. Set unique passwords using masked `\password`, store them in the company vault and install the root-owned credential files mode 0600. Use the company's rotation schedule. Verify the exact three approved round IDs and date boundaries. Existing test records stay in place. Enable the two logins only after deployment approval. No schema migration is required for this profile.
3. Verify the private bucket's Block Public Access, SSE-S3 and unversioned status. Scope the writer to GetBucketVersioning on the approved bucket and PutObject, GetObject and DeleteObject on the demo prefix. Verify the existing reader-role trust and GetObject-only scope. Use IAM role credentials via IMDSv2. Use approved consented fixtures and establish retention and cleanup ownership.
4. Build the reviewed release with Node.js 24 and `npm ci && npm run build`. Stage a root-owned release and the `/opt/rio-kolam/demo-current` and `/opt/rio-kolam/admin-current` symlinks. Create unprivileged service accounts matching the units. Put root-owned environment files in the directories referenced by the systemd units. Use mode 0700 for protected directories and mode 0600 for credentials. Generate distinct proxy tokens from 32 random bytes encoded as 64 lowercase hex characters. Generate the operator token and returning-code signing key separately as canonical 32-byte base64url. If prior demo codes must remain valid, install their original protected signing source as the returning key and use a different new operator token.
5. Set `NODE_ENV=production`, `RIO_RDS_STAGE=client-demo`, `RIO_RDS_HOST`, `RIO_RDS_REGION`, `RIO_RDS_DATABASE`, `RIO_RDS_CA_FILE`, `RIO_DEMO_S3_BUCKET` and `RIO_DEMO_S3_REGION` on the photo and admin services. Supply the regional AWS RDS CA. The photo service additionally uses `RIO_DATABASE_MODE=rds`, `PORT=4001`, `ENABLE_PRIVATE_RDS_REGISTRATION=true`, `ENABLE_PRIVATE_S3_UPLOADS=true`, `RIO_PRIVATE_DEMO_DYNAMIC_ROUNDS=true`, `RIO_PRIVATE_DEMO_FLEXIBLE_SYNTHETIC=true`, `RIO_PRIVATE_DEMO_INDIAN_MOBILES=true`, `RIO_PRIVATE_DEMO_MANUAL_LIFECYCLE=true`, `RIO_PRIVATE_DEMO_ROUND_IDS` and `RIO_PRIVATE_PHOTO_BUCKET_OWNER`. The admin uses the existing `sydney-live` web profile and its service settings above. The units supply credential-file variables.
6. The website adapter uses `ENABLE_PRIVATE_WEBSITE_ADAPTER=true`, `RIO_PRIVATE_ADAPTER_PORT=4300`, `RIO_PRIVATE_API_BASE_URL=http://127.0.0.1:4001`, `RIO_PRIVATE_API_ORIGIN=http://127.0.0.1:4401`, `RIO_PRIVATE_WEBSITE_PARTICIPANT_WORKFLOW=true`, `RIO_PRIVATE_WEBSITE_INDIAN_MOBILES=true`, `RIO_PRIVATE_WEBSITE_HTTPS_ORIGIN` (Vercel registration origin) and `RIO_PRIVATE_WEBSITE_GATEWAY_ORIGIN` (AWS TLS origin). The 4401 value is an internal origin identifier. No listener or tunnel is required on 4401.
7. Configure the approved reverse proxy with separate locations. Route `/api/admin/*` to loopback 4002. Route only the registration status, member-status, registrations and submissions endpoints under `/api/private-test/` to loopback 4300. Keep the JSON routes small and allow 11 MiB on the submissions route. Preserve exact Origin, Authorization, preflight, cookies where applicable and upload proof headers. Rate-limit requests, especially multipart uploads, and cap concurrent uploads to match EC2 memory. Reject other hosts and paths. Suppress application access logs and exclude request bodies, cookies, returning proofs, tokens and signed URLs from proxy logs.
8. Run `systemd-analyze verify` on the installed units and the proxy's config check. Verify the old members units own their expected listeners. At approved cutover, stop the old members photo and admin units to free 4001 and 4002, then run `sudo systemctl daemon-reload` and `sudo systemctl enable --now rio-kolam-demo-photo.service rio-kolam-demo-website.service rio-kolam-admin.service`. Verify `systemctl is-enabled`, `systemctl is-active` and `ss -ltn`. Confirm 4000 remains on its previous service and only HTTPS is externally available. For rollback disable and stop the three new units before restoring the prior members units; do not delete existing demo records.
9. After the owner deploys both Vercel projects, verify expired and missing upload tickets, an unauthorized admin session, a disallowed origin and invalid registration access. Run a consented new-registration test, retrieve its returning code securely, verify slots 2 → 1 → 0, verify that a third entry is rejected and verify both submissions and all four photos in the admin UI. Confirm signed image expiry and no unauthenticated object access. Keep the services available after review.

### Manual Vercel settings for both applications

Create separate Vercel projects from `contact-igt/Rio-dec-event` with production branch `feature/admin-panel`, Next.js preset, Node.js 24.x, `npm ci` and `npm run build`. Leave Output Directory framework-managed. Set vars for Production only and expose system environment metadata. Registration Root Directory is `frontend`, admin is `admin`. The registration defaults to the disabled static export outside this hosted profile. Use distinct browser origins and no trailing slash. Do not put secrets into variables prefixed with NEXT_PUBLIC.

| Project | Variable | Value |
| --- | --- | --- |
| Registration | `RIO_REGISTRATION_DEPLOYMENT` | `vercel` |
| Registration | `NEXT_PUBLIC_ENABLE_PRIVATE_TEST_FORM` | `true` |
| Registration | `RIO_REGISTRATION_SITE_ORIGIN` | Exact registration Vercel HTTPS origin |
| Registration | `RIO_REGISTRATION_UPSTREAM_ORIGIN` | Exact AWS HTTPS gateway origin |
| Registration | `RIO_REGISTRATION_PROXY_TOKEN` | Sensitive value matching EC2 website proxy credential |
| Registration | `RIO_DEMO_ACCESS_USER` | Authorized registration tester login name |
| Registration | `RIO_DEMO_ACCESS_PASSWORD` | Distinct sensitive ASCII credential of 24–128 characters without spaces |
| Admin | `RIO_ADMIN_DEPLOYMENT` | `vercel` |
| Admin | `RIO_ADMIN_SITE_ORIGIN` | Exact admin Vercel HTTPS origin |
| Admin | `RIO_ADMIN_UPSTREAM_ORIGIN` | Exact AWS HTTPS gateway origin |
| Admin | `RIO_ADMIN_PROXY_TOKEN` | Distinct sensitive value matching EC2 admin proxy credential |
| Admin | `RIO_ADMIN_S3_BUCKET` | Approved private demo bucket |
| Admin | `RIO_ADMIN_S3_REGION` | Approved private demo bucket region |

JSON registration operations use the protected Vercel function. Photo requests use the exact approved EC2 HTTPS origin, an upload ticket valid for up to five minutes and the existing participant proof. The browser sends the multipart request directly to EC2 so the normal Vercel 4.5 MB body limit does not reduce the existing two-photo allowance. See [Vercel Functions limits](https://vercel.com/docs/functions/limitations).

## 2026-12-05 — Standalone Vercel admin demo

Deploy the `admin` app from `contact-igt/Rio-dec-event`, production branch `feature/admin-panel`. Select Next.js, Node.js 24.x, Root Directory `admin`, Install Command `npm ci`, Build Command `npm run build` and the framework default Output Directory. Use the project's assigned Vercel HTTPS hostname. Use the Production environment and enable Vercel system environment variables. The hosted standalone profile fails closed in Preview and Development environments.

| Production variable | Value |
| --- | --- |
| `RIO_ADMIN_DEPLOYMENT` | `demo` |
| `RIO_ADMIN_SITE_ORIGIN` | Exact assigned Vercel origin such as `https://your-admin-project.vercel.app`, without a path or trailing slash |
| `RIO_ADMIN_DEMO_EMAIL` | The selected admin email |
| `RIO_ADMIN_DEMO_PASSWORD_VERIFIER` | The generated verifier value. Mark Sensitive |
| `RIO_ADMIN_DEMO_SESSION_KEY` | The generated signing key value. Mark Sensitive |

Set these variables in the admin project only. AWS settings and passwords are unnecessary for this profile. The password is entered into the Vercel demo login page during use. Vercel configuration stores the scrypt verifier and signing key. To generate the values from the selected password, use the following in a private PowerShell terminal at the repository root. The helper prompts through PowerShell, receives the password on standard input and prints only the two derived settings. Paste the values to the right of the equals signs directly into Vercel and close the terminal. Avoid screenshots, transcripts, chat and source files.

```powershell
$rioDemoPassword = Read-Host 'Enter your selected demo admin password' -AsSecureString
$rioDemoPointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($rioDemoPassword)
try {
    $previousEncoding = $OutputEncoding
    $OutputEncoding = [System.Text.UTF8Encoding]::new($false)
    [Runtime.InteropServices.Marshal]::PtrToStringBSTR($rioDemoPointer) | node .\admin\scripts\demo-secrets.mjs
} finally {
    $OutputEncoding = $previousEncoding
    [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($rioDemoPointer)
    $rioDemoPassword.Dispose()
}
```

Save the variables, deploy the admin project manually and open `/login` at its assigned HTTPS origin. Verify the dashboard identifies fictional demo data, the members list shows sample names, an entry shows both sample photos, and logout returns to login. To rotate credentials, generate and replace both secrets and redeploy. The currently deployed version keeps its original variables until replaced. Use the deployment controls to retire older demo deployments if necessary.

The demo uses 30-minute signed, host-only, Secure, HttpOnly, SameSite=Strict cookies and requires the exact configured Origin for login and logout. Sign-in throttling is per warm instance. Logout clears the browser cookie. A copied cookie can remain valid until its expiry. Deploying a new verifier or session key invalidates previous cookies on the new deployment. Fixture records only are served by this mode. Sample photo files are the existing credited public assets. The AWS-backed profile retains its existing authentication and storage.

## 2026-12-05 — IP-only HTTPS gateway on existing Sydney EC2

The user approved the existing public IPv4 `13.239.85.156`, ingress TCP 80 and 443 on the EC2 web security group and a free Let's Encrypt IP certificate. Both Vercel projects use the existing Invictus Global Tech Pro team. Keep the AWS Free Plan and existing RDS, S3, instance and public registration profile. No Elastic IP, domain, paid service or Vercel deployment is required for gateway preparation.

The Nginx HTTP and HTTPS templates are under `backend/deploy/rio-ip-acme.nginx.conf` and `backend/deploy/rio-ip-gateway.nginx.conf`. The HTTP site serves only the ACME challenge webroot. The HTTPS template routes only the hosted admin and approved registration API paths, keeps multipart requests on EC2 and applies upload size, rate and concurrency limits. Activate the HTTPS routes only after the hosted services pass their gateway authentication checks. The old laptop services are unsuitable for direct HTTPS forwarding.

The instance's application role has no EC2 security-group management permission. An authorized console operator must add TCP 80 and 443 from `0.0.0.0/0` to the existing `rio-backend-sg` in Sydney. Preserve the SSH rule and the attached `ec2-rds-1` and `ec2-rds-2` rules. Verify renewal and IP matching after ingress opens.

```bash
sudo /snap/bin/certbot certonly --dry-run --non-interactive --agree-tos \
  --register-unsafely-without-email --preferred-profile shortlived --webroot \
  --webroot-path /var/www/rio-acme --cert-name rio-demo-ip --ip-address 13.239.85.156
```

Repeat without `--dry-run` for trusted issuance. Check `snap.certbot.renew.timer` and run `sudo /snap/bin/certbot renew --cert-name rio-demo-ip --dry-run --run-deploy-hooks`. The installed deploy hook runs `nginx -t` and reloads Nginx. Use the real certificate's `fullchain.pem` and `privkey.pem` under `/etc/letsencrypt/live/rio-demo-ip/`. Verify the IP SAN and trust chain using an external HTTPS request with standard trust settings. The addresses of the upstream services remain on loopback. The certificate lifetime is 160 hours. If the auto-assigned IP changes, update the reviewed exact IP allowlist, certificate and environment origins together. See [Certbot IP certificates](https://letsencrypt.org/2026/03/11/shorter-certs-certbot) and [renewal behavior](https://eff-certbot.readthedocs.io/en/stable/using.html#renewing-certificates).

The exact approved gateway value for `RIO_ADMIN_UPSTREAM_ORIGIN`, `RIO_REGISTRATION_UPSTREAM_ORIGIN` and EC2 `RIO_PRIVATE_WEBSITE_GATEWAY_ORIGIN` is `https://13.239.85.156`. Keep the Vercel browser origins separately configured with the actual registration and admin project URLs. Set the other Production values in the Vercel table above. The server-only proxy tokens are staged at `/etc/rio-kolam/admin-live/proxy-token` and `/etc/rio-kolam/demo-website/proxy-token` in mode 0600. The authorized owner can transfer each token from protected storage into its corresponding Vercel secret through the company secure credential workflow. Do not copy secret values to chat or store them in Git.

Before cutover, confirm the existing private IAM permissions and required database roles. The read-only STS readiness probe could not assume the dedicated hosted admin S3 reader role. Keep the local demonstration available until all checks pass. Confirm the two actual Vercel origins, test the gateway on EC2, then deploy in Vercel manually. Retain the baseline service on port 4000 and the existing public registration setting.

## 2026-12-05 — Registration ID migration rollout

The new migration is separate from the initial migration and the HTTPS gateway. It needs a coordinated release for the registration writer, website adapter and admin readers because older releases expect the long participant ID. In the separately approved rollout window, confirm a recoverable database point, take a count-only preflight of participants, submissions and images, and pause only affected registration/demo writers. Keep the port 4000 health service, Nginx and certificate configuration in place.

Use the existing, protected PostgreSQL migration credential workflow and `npm run db:migrate` with the reviewed release. Verify the existing record counts and internal keys, that the new sequence starts above all backfilled IDs, and that only the authorized writers have sequence usage. Verify a previously issued returning code and both linked photos with an approved sample. Activate the compatible writer, adapter and admin release together after checks. Keep the public competition registration disabled. This change does not apply the migration to RDS or to the persistent local development database.

## 2026-12-05 — Restricted live registration and judging cutover

The existing EC2 IPv4 now serves a trusted Let's Encrypt IP certificate. The current certificate expires December 12, 2026 UTC. Certbot's staging issuance, trusted issuance and renewal dry run with the Nginx reload hook passed. The renewal timer is active. The HTTPS preflight listener returns 404 to application routes while the hosted profiles are pending. Keep the older loopback-only services and port 4000 baseline available during preparation.

1. Supply both exact Vercel Production HTTPS origins. Name the authorized demonstration operator and confirm the existing RDS migration window and DBA access. Use the existing protected credentials workflow. The read-only RDS probe confirmed neither the sequential participant migration nor the judging migration is applied and the three hosted login roles are absent. Existing laptop roles remain valid.
2. Use the reviewed release and the established `npm run db:migrate` workflow for `20261205000000_participant_registration_ids` and `20261205010000_judging`. Coordinate with the old private writers because the former UUID-based registration writer is incompatible with the new format constraint. Verify row counts, linked photos and an existing returning code.
3. Provision the scoped hosted photo writer and admin reader described above, plus the separate `rio_judging_writer`. Create the judging role with NOLOGIN, NOINHERIT, NOSUPERUSER, NOCREATEROLE, NOCREATEDB, NOREPLICATION and NOBYPASSRLS. Apply `backend/deploy/judging-grants.sql` as the authorized migration owner. Use masked `\password rio_judging_writer`, then authorize login. Keep the password in a root-owned mode-0600 credential file. Verify the dedicated admin image role can be assumed from EC2 before exposing the hosted admin.
4. Configure the approved EC2 services with exact browser origins and verified RDS TLS. The admin unit requires `RIO_ENABLE_JUDGING=true` and `RIO_JUDGING_DB_PASSWORD_FILE=%d/judging-db-password` in its systemd override, plus a `LoadCredential=judging-db-password:<protected-root-file>` mapping. Keep the ordinary admin connection read-only. With active protected services on 4001, 4002 and 4300, replace the fail-closed HTTPS preflight Nginx virtual host with the reviewed `rio-ip-gateway.nginx.conf` and validate/reload. Check missing bearer, bad origin, unauthorized image and forbidden role requests before testing.
5. Maintain the existing two Vercel projects and deploy manually. Set variables only for Production, with Vercel system metadata enabled. Use `feature/admin-panel`, Next.js, Node 24, existing install/build commands and framework-managed output. The roots remain `frontend` and `admin`.

| Vercel project | Key | Value |
| --- | --- | --- |
| Registration | `RIO_REGISTRATION_DEPLOYMENT` | `vercel` |
| Registration | `NEXT_PUBLIC_ENABLE_PRIVATE_TEST_FORM` | `true` |
| Registration | `RIO_REGISTRATION_SITE_ORIGIN` | Exact registration Production HTTPS origin |
| Registration | `RIO_REGISTRATION_UPSTREAM_ORIGIN` | `https://13.239.85.156` |
| Registration | `RIO_REGISTRATION_PROXY_TOKEN` | Secret matching protected EC2 website adapter token |
| Registration | `RIO_DEMO_ACCESS_USER` | Authorized tester username |
| Registration | `RIO_DEMO_ACCESS_PASSWORD` | Secret separate tester password, 24–128 non-space ASCII characters |
| Admin | `RIO_ADMIN_DEPLOYMENT` | `vercel` |
| Admin | `RIO_ADMIN_SITE_ORIGIN` | Exact admin Production HTTPS origin |
| Admin | `RIO_ADMIN_UPSTREAM_ORIGIN` | `https://13.239.85.156` |
| Admin | `RIO_ADMIN_PROXY_TOKEN` | Secret matching the distinct EC2 admin token |
| Admin | `RIO_ADMIN_S3_BUCKET` | `rio-kolam-submissions-dev-sydney` |
| Admin | `RIO_ADMIN_S3_REGION` | `ap-southeast-2` |

The root-managed admin verifier, PostgreSQL passwords, AWS role credentials and judging password stay on EC2. The administrator signs in at `/login` and creates the test judges at `/judges`. Share initial judge passwords through the approved secure channel. Judges sign in at `/judge-login`. Set the required week roster before any draft is saved. Verify the full consented demo with two photos per entry, one short participant ID, short entry references, protected image reads, two independent scores, provisional and final averages, and the highest eligible weekly entry. Keep public competition registration disabled.


## 2026-12-07 -- Weighted judging deployment runbook

Approval for the hosted rollout is separate. Keep the current Vercel Production deployment in place until its matching admin backend is running. Both Vercel projects track feature/admin-panel for Production. The user directed that the weighted-scoring commit stay local until separately approved. Before any future approved push, in both Vercel projects select Settings > Build and Deployment > Ignored Build Step > Don't build anything, or verify an equivalent existing release control. This is a future manual action and was not applied. Keep port 4000 and the registration and photo services running.

1. On EC2, stage the reviewed commit in a new root-owned release directory under /opt/rio-kolam/hosted-releases using the existing release process. From its backend package (the directory containing package.json and prisma.config.ts), run npm ci and npm run build. Keep the existing admin environment, CA, account and credential files.
2. Recheck the RDS latest restorable point in the Console. With verified TLS and the authorized DBA session, record migration status, row counts and scoring history counts. Confirm the new precision migration is the only pending migration. Pause only the admin writer with sudo systemctl stop rio-kolam-admin.service.
3. From the staged backend directory, run npm run db:migrate and npm exec -- prisma migrate status with MIGRATION_DATABASE_URL supplied only to the subprocess via the existing secure credential procedure. Use the RDS migration owner rio_migrator, the existing Sydney RDS hostname and database, the approved RDS CA, sslmode=require and sslaccept=strict. Use a masked prompt, percent-encode the password in memory, and unset the URL and password as soon as the commands finish. The previous release-specific cutover launcher points at an older commit and must not be used for this release.
4. In the TLS DBA session, confirm judge_scores.total and judge_score_revisions.total are numeric(5,2) and the before/after row counts match. Verify a historical score and its revision plus the immutability trigger. Point only /opt/rio-kolam/admin-current to the staged backend directory using the existing atomic release symlink procedure. Run sudo systemctl start rio-kolam-admin.service and systemctl is-active rio-kolam-admin.service. Check denied anonymous requests at https://13.239.85.156/api/admin/auth/me and authenticated responses with scale weighted-tenths-v1, before enabling judge use. If any check fails, leave judging unavailable and review the forward fix before allowing writes.
5. After approved Git push, manually deploy only the existing Admin Vercel project from the same commit, root admin, with existing Production environment values. In Deployments, find the canceled deployment for that commit, select Redeploy, and clear Use project's Ignore Build Step. Confirm the commit and Production target before proceeding. Leave the Registration project on its existing deployment. Verify the current admin and separate judge logins, the weighted scoring form, preserved historic scores, and guarded finalization. Tie-breaking, winners and publication remain gated. No registration website redeployment or new AWS resources are needed.


## 2026-12-07 -- Coordinated weighted scoring and administrator handover

Use this alongside the weighted scoring deployment runbook above. The feature branch is held locally because both Vercel projects track it for Production. After separate approval, first block automated Production builds in both projects or verify the equivalent release control. Push only the reviewed feature/admin-panel commit. Stage and build that revision on EC2, recheck the RDS recovery point and row counts, pause rio-kolam-admin, apply the one pending weighted migration with the masked rio_migrator workflow, and verify both numeric columns, ledger, preserved counts and trigger. Switch only the admin-current symlink and start and verify the hosted API. Then manually deploy that exact Admin Vercel revision. Keep the registration project, port 4000, and storage unchanged.

Provision the approved Rio Hospital account separately. The operator must provide a distinct authorized email and choose and confirm the password in a local masked prompt. The existing admin account provisioning command supports an optional display name. Its --candidate mode reads an email, password and displayName JSON object from standard input and takes only the new absolute verifier file path on the command line. Use protected storage, keep password values out of shell arguments and never print the verifier. Stage the verifier as root:root mode 0600 at /etc/rio-kolam/admin-live/rio-hospital-candidate.json only after hosted authorization.

During the approved validation window, add a dedicated systemd drop-in for rio-kolam-admin.service. Use LoadCredential=candidate-account:/etc/rio-kolam/admin-live/rio-hospital-candidate.json; Environment=RIO_ADMIN_CANDIDATE_ACCOUNT_FILE=/run/rio-kolam-admin/candidate-account.json; and ExecStartPre=/usr/bin/install -m 0600 %d/candidate-account /run/rio-kolam-admin/candidate-account.json. Keep the existing account credential mapping. Run sudo systemctl daemon-reload, sudo systemd-analyze verify /etc/systemd/system/rio-kolam-admin.service, and sudo systemctl restart rio-kolam-admin.service. Check sign-in with both addresses, the Rio Hospital label, session logout, and judge access. The API rejects a candidate address already used by the primary admin or a judge.

Only after separate replacement approval, keep a root-only protected backup of the original account verifier, place the verified candidate verifier at the primary account path using the existing atomic file replacement procedure, and remove the candidate-only drop-in in the same change window. Reload systemd and restart only the admin service. Verify Rio Hospital login, then confirm the two-account verification window is closed. If validation fails before replacement, remove only the candidate drop-in and restart the existing admin service. This rollout uses no new resources or paid services.


## 2026-12-07 -- Consolidated event rollout with existing Vercel automation

Do not push feature/admin-panel before completing approval and backend verification. Both Vercel projects currently track that branch. Keep their automatic deployment settings unchanged.

1. Verify the existing authorized SSH source, RDS Available status and current latest restorable time. In the existing TLS-verified DBA session record the migration ledger, participants, rounds, submissions, image rows, finalized scores and revisions, and latest row updates. Confirm the recovery point covers the baseline. Obtain the approved private writer pause and authorized DBA credential entry before production writes.
2. Transfer a checksummed git archive of the reviewed local commit to the existing EC2 release process before pushing. Build with npm ci and npm run build. Review the two pending migrations from the hosted ledger, 20261207000000_weighted_judge_score_precision and 20261207010000_weekly_publication. In the approved window pause only rio-kolam-admin, rio-kolam-demo-photo and rio-kolam-demo-website. Keep port 4000 active.
3. As the existing rio_migrator through the verified Sydney CA, run npm run db:migrate and npm exec -- prisma migrate status. Apply backend/deploy/event-results-grants.sql as the object owner. Verify both score columns and applied migration checksums, unchanged existing row counts, the publication table and published-results view, and the finalized-score and publication immutability triggers.
4. Switch the existing admin and demo release symlinks. Preserve the primary verifier and use the previously documented candidate drop-in to stage the approved Rio Hospital account only after authorization. Do not replace the original. Configure the participant updates opt-in on the photo service if approved. Leave publication disabled and certificate eligibility disabled until client approval. Set the approved winner count and repeat-winner policy explicitly before offering selections.
5. Update the existing gateway config with the reviewed backend/deploy/rio-ip-gateway.nginx.conf routes. Run sudo nginx -t before reload, then start the three isolated services. Verify port 4000, the admin and judge roles, weighted scoring API, protected updates, denied certificate requests, and an empty public results feed when nothing has been published. Verify both administrator sign-ins without logging credentials.
6. Only after the hosted backend passes, push the verified revision to rio/feature/admin-panel and let the existing Vercel integration build both frontends. Leave origins and automation settings in place. Verify registration, admin, judge, landing winners, and participant updates on the resulting deployments. Test publication with disposable data locally only. Keep public registration and actual publication gated.

Current live baseline probes: gateway anonymous admin access 401, registration website anonymous access 401, and admin login 200. EC2 SSH timed out, so current hosted counts, RDS recovery point and cutover remain pending. No hosted write, resource change or push was performed.


## 2026-12-07 — Final pre-deployment checklist

1. Keep current Vercel automation unchanged and leave the feature branch unpushed until the compatible EC2 release passes. Authorized SSH access is the existing blocker. Confirm the RDS Console recovery point covers the current TLS-verified counts and migration ledger before pausing the admin, private photo and website adapter units. Keep port 4000 active. Stage the full backend release from the reviewed local commit, including assets/rio-hospital-logo.png and lockfile dependencies, then run npm ci and npm run build.
2. With the masked migration-owner workflow in the existing Sydney environment, run npm run db:migrate and npm exec -- prisma migrate status. Verify only the expected pending migrations were applied (20261207000000_weighted_judge_score_precision and 20261207010000_weekly_publication), then apply deploy/event-results-grants.sql. Compare app, score and revision counts with the baseline and verify numeric precision, scoped roles, publication immutability and an empty published view before release. The final pre-deployment refinement adds no migration. On local PostgreSQL, use the same migration commands against a verified local owner connection and grant SELECT on the published view to rio_admin_reader instead of the hosted reader name. Do not grant hosted roles in the local cluster.
3. Install the reviewed release at the existing admin-current and demo-current symlinks. Preserve the existing settings, admin verifier, returning-code key, database credentials, S3 bucket/IAM role and pinned TLS CA. Use the candidate account drop-in documented above for the protected Rio Hospital verifier. Verify both admin logins and judge separation before any separately approved replacement. Update only the reviewed gateway route file and run sudo nginx -t before reload. Start the three units and verify their loopback listeners, authenticated routes, /api/ready and anonymous denials.
4. Admin configuration uses RIO_EVENT_WINNER_COUNT=3 and RIO_EVENT_REPEAT_WINNERS=allow by default. Keep RIO_EVENT_PUBLICATION_ENABLED=false until authorized. On the private photo service, set RIO_EVENT_PARTICIPANT_UPDATES_ENABLED=true only for approved testing. Both admin and photo certificate routes require RIO_EVENT_CERTIFICATES=winners; otherwise leave disabled. PDF previews are clearly marked DEMO TEMPLATE. Final signature, sponsor and artwork need approval. Use approved round instants with explicit +05:30 offsets in the existing schedule configuration and verify all windows and private round IDs. The DB stores timestamptz, and the interfaces display Asia/Kolkata.
5. After backend and recovery checks pass, push only the reviewed feature/admin-panel commit. Let the existing Vercel Git integration build both projects using their current origins and protected environment. Verify all panel sign-ins, private registration guards, published-only feed, weekly ranking and certificate access. Exercise publication and mutation against a disposable local database only until real results are approved. Public registration remains disabled.
6. Rollback: retain the previous symlinks and Nginx config. Before enabling publication, pause the changed units and restore only compatible releases and gateway config. Run nginx -t and service/HTTPS probes after reload. Do not down-migrate or revert decimal columns. After any new scoring or publication writes, use a forward fix or an approved recovery plan and retain the current data. A frontend rollback must match the running API score contract. Recheck health, protected reads and publication state before reopening staff access.

Local Admin and Judge restart after migration and build: PowerShell, set the approved local profile and run & (Join-Path $env:LOCALAPPDATA 'RIO/admin-local-5432/Restart-LocalAdmin.ps1') -Service All. Start the landing dev server with npm.cmd --prefix frontend run dev for the static/local registration path. The hosted-profile publication and certificate paths use the local isolated integration harness or existing protected adapter configuration. For test cleanup, let the PostgreSQL test suite dispose of its own cluster and in-memory photos. Never delete production rows, photos or publications by prefix. Any separately approved live cleanup must review exact synthetic identifiers, explicit ownership and a recovery point first.

Performance: the gallery retains server pagination and scoped, short-lived S3 images. Rankings deduplicate and sort once, page 40 names at a time, and include only eligible prize candidates plus cutoff ties in selection. The current query reads one week's submissions and finalized marks before rank calculation, so watch RDS latency and peak roster/entry counts. The bounded local regression covers 4,500 participants and 9,000 entries in ranking logic. Hosted concurrency and capacity remain a post-approval verification.

## 2026-12-11 — Client handover corrections and official cutover boundary

The Sydney candidate is staged at `/home/ubuntu/rio-handover-stage.8Cgi2I9W`. The guarded launcher is `/run/rio-handover-cutover/cutover.sh`. Require RDS Available, a recovery point less than 20 minutes old covering protected writes, the masked migration-owner login, an empty reservation lane, and matching protected snapshots before release. Apply only `20261211050000_competition_handover` and `backend/deploy/competition-handover-grants.sql` to `rio_kolam_client_demo`. The launcher retains the existing service environment and keeps port 4000 online. The Nginx change raises the request limit to 3 MiB only for the sponsor save endpoint. Keep the prior release and Nginx config for rollback. Verify registration status, staff access, port 4001 and public result continuity before pushing the compatible frontend.

The existing Vercel registration origin still routes through the isolated Sydney demo adapter and its December 11 22:00 IST deadline. Keep its testing disclosure. Official handover requires a separately approved review and migration of the official database and role grants, a dedicated official profile for the photo writer, Admin API and adapter using protected credentials and explicit access policy, and reviewed routing of both Vercel projects to that profile. Validate private S3 object prefixes and separate certificates/results, and verify existing Admin and Judge access, recovery and read-only registration status against the official database while registration stays closed. The client enters the confirmed schedule and explicitly activates it after launch approval. Do not copy demo records or extend the demo gate as a production workaround.

Run the developer inventory through TLS-verified psql on the isolated demo database only. Use `psql -X -v ON_ERROR_STOP=1 -v competition_id=APPROVED_UUID -v approved_name='APPROVED_EXACT_NAME' -f backend/deploy/demo-competition-cleanup-preview.sql`. Substitute the explicitly reviewed ID and name, one competition at a time. The inventory runs read-only and reports dependent records and shared photo references. Any permanent cleanup requires separate exact-ID approval, a fresh recovery point and a reviewed transaction covering dependent records. After commit, reconcile only exact unreferenced S3 keys under the approved scope. Leave shared photos, organization-wide accounts, the official database and other competitions untouched.

Sydney used the 17:17 IST recovery point and the masked migration owner. The guarded deployment applied the single demo migration and its scoped grants. Protected database and published-result fingerprints matched. Port 4000 kept PID 81646. The first Nginx sponsor probe returned 404 from the nested location; that location now explicitly proxies to the unchanged loopback Admin service. A 32 KiB request receives 401 at the sponsor route and 413 at the unchanged general Admin route. The existing service configuration and official database remain in place.

## 2026-12-12 — Official competition handover

The isolated test database is `rio_kolam_client_demo`. The official target is `rio_kolam` on the existing Sydney instance with three retained historical schedule rows and no competition, participant, submission or photo rows in the preflight. The official profile uses its own photo, judging and read-only roles, protected systemd credentials, the existing trusted RDS CA, and the existing private bucket under `private-photo-tests/official/`. It serves no legacy schedule or result fallback. New submissions require an actively configured competition and its current round. Both Admin account verifiers stay in place. The exact existing Judge account may be transferred through a protected verifier-only stream if the official roster is empty.

The root-staged guarded cutover at `/run/rio-official-cutover/cutover.sh` requires RDS Available and a recovery point under 20 minutes covering protected writes, plus masked DBA and migration-owner login. Use the candidate built on Sydney. Preserve ordinary port 4000, verify authenticated port 4001 and the empty official public snapshot, and check gateway readiness before the Vercel-triggering push. The existing Vercel token and origins identify the official adapter via its authenticated server-to-server status. The existing frontend environments can stay as configured. An explicitly selected `RIO_REGISTRATION_PROFILE=official` can additionally pin the Registration Vercel gateway after verification. Official activation and schedule entry remain client actions.

The approved demo exact-ID inventory is protected at `/run/rio-handover-inventory.lqkq1asR`. All 31 private recovery copies passed matching size and ETag checks. The cleanup launcher requires the verified official release, a current recovery point, the approved row counts, unchanged object references and the masked migration-owner login. Its SQL is restricted to `rio_kolam_client_demo`. It preserves the judge roster, migration history and database schema, and deletes only the exact approved S3 source keys after verified SQL cleanup. Keep private recovery copies until the operator completes the agreed recovery period. The dry-run and destructive SQL were exercised on disposable PostgreSQL before any hosted cleanup.

The guarded Sydney official profile was verified using the 10:07 IST recovery point. The official rounds passed the original-column fingerprint after the additive migrations. Existing administrator account files and the approved Judge account were retained. Port 4000 did not restart.

## 2026-12-12 — Admin weekly records release

The existing official profile remains in service. Sydney staging reuses the official application dependencies and private gateway. The cutover restarts only the Admin API. It requires an Available RDS instance, a recovery point under 20 minutes old covering protected writes, an empty official baseline and identical post-restart row and roster fingerprints. The photo and registration adapter PIDs and port 4000 must remain unchanged. No migration, role grant, schedule change or cleanup runs in this release. The previous Admin symlink is retained for rollback. Both existing Vercel projects still build the deployment branch.

## 2026-12-12 — Official contact and draft saves

The official gateway uses the existing Admin API JSON limit of 128 KiB only for the competition collection and individual UUID settings routes. All other limits and routing remain unchanged. The rollout used nginx -t and a graceful reload with a configuration rollback copy. Probes verified unsigned requests still return 401, oversized requests return 413, and application PIDs remain unchanged. No database or application-service cutover was required.

## 2026-12-12 — Shortlist confirmation and Rankings

Roll out the versioned shortlist API to the Sydney Admin service only. Verify a fresh RDS recovery point, official registration and port 4000 readiness, and unchanged registration service PIDs and official data fingerprints. No migration or grant change is required. The previous Admin symlink is the rollback target.

## 2026-12-12 — Recovery and final UI corrections

Roll out the compatible Sydney Admin and private photo/recovery services with a fresh recovery point covering protected writes. Gate the photo process restart on registration being closed and zero upload reservations. Keep port 4000 and the website adapter running. Compare protected records, request and verifier fingerprints, and verify TLS and gateway readiness. No migration or role change.

## 2026-12-12 — Admin winner contacts and layout

The winner-contact release changes only the Admin API on Sydney. Use the existing fresh RDS recovery check and compare official data fingerprints and registration service PIDs before and after. Do not restart port 4000, the private photo API or the website adapter. No migration or grant changes are needed.

## 2026-12-14 - Phase 2 revised competition workflow

Pending a separately approved coordinated release. Verify RDS availability and a fresh recovery point covering protected writes. Review/apply migration 20261214000000_revised_competition and backend/deploy/revised-competition-grants.sql for the authorized database profile under the established cutover procedure. Keep the port 4000 baseline online. Install the route-specific 21 MiB gateway cap for /api/private-test/submissions after nginx -t. Deploy and verify the compatible Admin, photo API and website adapter first. Photo bytes and person checks go directly to the existing EC2 HTTPS route and private storage. Vercel only handles the bounded JSON control requests, because its default Function payload limit is 4.5 MB. Verify real near-limit JPEG/PNG uploads, memory and concurrent load, person detection, private S3 access and rollback on hosted infrastructure before setting RIO_LARGE_PHOTO_GATEWAY_READY=true on the adapter. Only then release the coordinated frontends. The migration defaults all existing events to legacy behavior and does not activate a competition or change schedules.

## 2026-12-14 - Phase 3 final verification and coordinated release

Phase 3 supersedes the Phase 2 proposed 21 MiB gateway change for this release. Keep the existing 11 MiB upload route and leave RIO_LARGE_PHOTO_GATEWAY_READY unset or false in both hosted upload services. When SSH is restored, verify current units, release targets, verified-TLS PostgreSQL connectivity, service credentials and EC2/RDS capacity. Stage the exact audited commit separately. On the already-provisioned official profile, use the existing guarded release process for the Admin API, photo API and website adapter; the initial official bootstrap script is for first-time provisioning. Before any cutover, record RDS Available and a recovery point under 20 minutes old newer than the last protected write. Capture protected-data fingerprints and zero pending reservations; wait for a safe photo writer window. Apply only migration 20261214000000_revised_competition and revised-competition-grants.sql. Validate all service profiles, compare fingerprints without exporting personal data, restart only necessary services, verify authenticated readiness and gateway retries while preserving port 4000, and confirm legacy rollback targets. Push only after Sydney passes. Verify Git/Vercel revision and read-only public/staff URLs. Later enable 10 MiB in both services only after route-specific 21 MiB gateway validation and staged isolated load tests. Do not apply those larger limits during this blocked release.

## 2026-12-14 - Final-round allowance and sponsor marquee

The final-round allowance and sponsor release publishes the Registration and Admin Vercel builds from feature/admin-panel. Existing hosted backend already enforces ONCE and the database tests did not require changes to server source, schema, grants, or services. Keep the official competition inactive during production smoke checks.
