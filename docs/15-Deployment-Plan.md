# Deployment plan

> See [[20-Approval-Gates]] for approved scope and current status.

The company Vercel frontend is deployed per the user. The Sydney development infrastructure is provisioned and manually verified per the user. Application setup and deployment await review. The checklist below records the baseline and remaining gates.

## Sydney setup reported verified

Sydney (`ap-southeast-2`) is supervisor-approved for temporary cloud development. Mumbai (`ap-south-1`) is the intended future region once access and approval are available. Local PostgreSQL remains the local development path. Sydney testing uses synthetic data. Plan a separate Mumbai cutover and data-residency review before any real participant data is moved or collected.

| Component | Reported configuration and checks |
|---|---|
| EC2 `rio-kolam-backend` | `t3.micro`, Ubuntu Server 24.04 LTS, 20 GiB gp3, Node.js 24.23.0, npm 11.21.3 and 2 GB swap. Instance checks 3/3 passed. SSH recovered after refreshing the security group's My IP rule. Installed 19 security updates and the latest login showed zero immediately available. PostgreSQL client 16.15, AWS CLI v2 and `rio-kolam-ec2-role` are present. Cloned `12582b3100bf66ad8976824301545927e45f2911`, installed dependencies, and passed Prisma generation, backend build and all six security regressions. |
| RDS `rio-kolam-db` | PostgreSQL 17.12 on `db.t4g.micro`, database `rio_kolam`, port 5432, 20 GiB gp2, private endpoint, one-day backup retention under the current plan. Separate restricted runtime and migration roles with separate passwords both logged in over TLS. Sydney regional CA resolved P1011. Prisma rejected the connection without the configured CA and succeeded with the correct CA. OpenSSL independently verified the certificate and hostname. The initial migration is applied. Four application tables and the Prisma ledger were verified, and all four application tables were empty. Runtime queried all four and has SELECT, INSERT, UPDATE and DELETE on those tables only. It cannot create tables or read the ledger. The migration credential was removed from the shell. |
| S3 `rio-kolam-submissions-dev-sydney` | Sydney, private, public access blocked, SSE-S3 and ACLs disabled. `rio-kolam-s3-access-policy` attached via `rio-kolam-ec2-role`. STS verified role authentication, and S3 upload, read and delete passed from EC2. Temporary objects were cleaned up. No permanent access keys were created. |

These are user-reported results. The infrastructure preparation review used local repository and documentation evidence.

## 2026-12-03 — Secure RDS application integration

**Phase 1 status:** Implemented — Awaiting Review. The separate Sydney RDS health/readiness profile and regression tests passed local validation. The EC2 installation, role setup and initial migration below are historical procedures completed per the user. The DBA changes and service rollout steps require separate approval.

### Phase 1 configuration and later work

1. **Separate configuration paths.** Add a focused runtime configuration module, wire it into `backend/src/server.ts`, and update `backend/.env.example` with inert examples. `RIO_DATABASE_MODE=local` is the default and retains the current `DATABASE_URL` and `localRegistrationConnectionString` checks for local registration. RDS mode rejects `DATABASE_URL` and migration credentials. In development it also rejects the local registration opt-in. In production the route stays unmounted regardless of registration flags. Neither mode may fall back to the other after a configuration or connection error. Keep `backend/prisma.config.ts` and the applied migration unchanged.
2. **Pin the RDS target.** Require `RIO_RDS_STAGE=sydney-development` and the owner-approved instance DNS endpoint in `RIO_RDS_HOST`. Accept a bare DNS name matching the known `rio-kolam-db` instance naming pattern and Sydney suffix `.ap-southeast-2.rds.amazonaws.com`. Reject IPs, aliases, URLs, custom ports, query options and wrong-region targets. A future region or instance change requires separately reviewed configuration. Pass explicit `host`, port 5432, database `rio_kolam`, user `rio_runtime`, password read from the credential file and `-c search_path=public` to `PrismaPg`. Reject inherited target, role, startup and alternate routing variables in RDS mode. Keep bounded pool size and timeouts. Use the private network path from EC2 and keep RDS ingress restricted to its approved security group.
3. **Require TLS.** Load the approved regional bundle from the absolute `RIO_RDS_CA_FILE` path. Fail closed if it is missing, empty, unreadable or invalid. Configure Node PostgreSQL with the explicit `ssl` object, the regional CA, required certificate validation and default hostname verification for the exact RDS DNS name. Supply no `connectionString` in this path, since URL SSL options can replace the explicit TLS object. Reject insecure TLS environment settings. Keep warnings and readiness errors generic. The completed administrator, CLI and OpenSSL checks provide infrastructure evidence. The new application's positive and negative TLS checks still need to pass. [AWS RDS TLS](https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/PostgreSQL.Concepts.General.SSL.html) · [node-postgres TLS configuration](https://node-postgres.com/features/ssl)
4. **Keep registration gates independent.** The first RDS rollout is the loopback health/readiness service on `127.0.0.1:4000` with `NODE_ENV=production`. It must return 404 for registration even if either opt-in is set. The local development flag continues to open only the local path. In a separately approved change, add `ENABLE_PRIVATE_RDS_REGISTRATION` (default false) for a distinct development process on `127.0.0.1:4001`. Require the Sydney RDS profile, that exact listener and a nonempty `RIO_PRIVATE_REGISTRATION_TOKEN_FILE` containing a high-entropy, revocable operator token. Verify the token in constant time before parsing the body or invoking the existing registration handler. Preserve the Origin check, rate limit and payload bounds. Origin is not authentication. Use a source-restricted, authorized SSH tunnel and an operator-only API client. Leave port 4001 out of reverse-proxy routes, inbound security group rules, Vercel, and the public frontend. Store neither token nor data from the private test in browser bundles or logs. Approve a synthetic-data retention and cleanup process before testing and stop the test service at the end of the window.
5. **Validated Phase 1 locally.** `backend/test/backend-config.test.mjs` covers effective driver settings, rejected configuration and TLS overrides, invalid credential files, production registration gates and health/readiness with a stub. An ephemeral OpenSSL fixture verifies TLS acceptance for the trusted CA and correct hostname, and rejection for a wrong CA or hostname. All 13 tests passed, including the six existing loopback guard tests. Tests of private tokens and real RDS readiness belong to later authorized work.

### Environment contract

| Variable | Purpose |
|---|---|
| `RIO_DATABASE_MODE` | `local` by default, `rds` only in the approved EC2 configuration. |
| `DATABASE_URL` | Existing local PostgreSQL URL. Leave unset in RDS mode. |
| `RIO_RDS_STAGE` | Required literal `sydney-development` for this RDS integration. |
| `RIO_RDS_HOST` | Required approved RDS instance DNS endpoint, without a scheme or port. |
| `RIO_RDS_CA_FILE` | Required absolute path to the approved Sydney regional CA bundle. |
| `RIO_RDS_RUNTIME_PASSWORD_FILE` | Required absolute path to the service credential for `rio_runtime`, injected by systemd. |
| `NODE_ENV`, `PORT`, `FRONTEND_ORIGIN` | RDS Phase 1 requires production and an unset frontend origin. The loopback service defaults to port 4000. A later private test may use a different profile and listener. |
| `ENABLE_LOCAL_REGISTRATION` | Existing local-only opt-in. False in both RDS services. |
| `ENABLE_PRIVATE_RDS_REGISTRATION`, `RIO_PRIVATE_REGISTRATION_TOKEN_FILE` | Reserved for later work. The Phase 1 server never mounts registration on RDS, including if either opt-in flag is set. |
| `MIGRATION_DATABASE_URL` | Migration CLI only. Keep out of both application units. Existing RDS migration is complete. |

### Runtime privilege reduction for DBA review

The user reports SELECT, INSERT, UPDATE and DELETE on all four application tables. Neither endpoint in the first rollout needs table privileges. Health does not touch the database, and readiness uses `SELECT 1` as `rio_runtime`. Keep database CONNECT and approved schema USAGE. For the isolated registration test, the existing Prisma insert with a returned public ID and duplicate lookup need SELECT and INSERT on `public.participants` only. UPDATE, DELETE, and all rights on `rounds`, `submissions`, and `submission_images` are excessive for this step. Leave ownership, DDL and the migration ledger with `rio_migrator`. The database owner should check grants inherited through roles or PUBLIC before assuming a direct revoke removed access.

**DB owner, after separate grants approval:** For health/readiness, review and apply the following as the table owner. Verify both connection/schema privileges and effective table privileges, including any column grants and role memberships.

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

Only after approving the private write test, run `GRANT SELECT, INSERT ON TABLE public.participants TO rio_runtime;` as the owner and verify the other tables and ledger stay inaccessible. To close the approved test window, stop the test service and run `REVOKE SELECT, INSERT ON TABLE public.participants FROM rio_runtime;`.

### Exact deployment sequence for a later approved health-only rollout

**Manual owner prerequisites.** Approve the implementation and release SHA, private security-group path, regional CA provenance, database privilege reduction, and service credential storage. Preserve the existing local `.env`. Use a dedicated service user, a root-owned, mode-0600 password source at `/etc/rio-kolam/rds-runtime-password` populated through the company secret workflow, and a root-managed readable regional bundle. Never put either database password, the test token or a URL containing them in shell arguments, tracked files or Vercel settings. Reuse the systemd unit in step 6 below. It is a plan, and it should use the verified absolute Node binary path rather than assume how Node was installed.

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

**Codex after approval.** Fetch and build the pinned revision as an unprivileged deploy user. Preserve production, the local checkout and any previous EC2 release.

```bash
umask 022
REL='<full-reviewed-release-sha>'
REPO_SSH='<approved-company-repository-ssh-url>'
sudo install -d -m 0755 -o "$(id -un)" /opt/rio-kolam/releases
git clone --no-checkout "$REPO_SSH" "/opt/rio-kolam/releases/$REL"
git -C "/opt/rio-kolam/releases/$REL" checkout --detach "$REL"
git -C "/opt/rio-kolam/releases/$REL" rev-parse HEAD
cd "/opt/rio-kolam/releases/$REL/backend"
test -f package-lock.json && test -f prisma/migrations/20261202000000_initial_core/migration.sql
export PATH="/opt/rio-node24/bin:$PATH"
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

If `runtime_create` is true, stop and have the database owner review inherited/PUBLIC grants. Health and readiness need only CONNECT and a successful `SELECT 1`. Add `SELECT, INSERT` on `public.participants` only for separately approved private registration testing after migration. Also verify backend and Prisma CLI TLS independently. [AWS regional CA bundles](https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/UsingWithRDS.SSL.html) · [Prisma pg adapter TLS](https://www.prisma.io/postgres/ssl-connection-error)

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

Review the finished `20261202000000_initial_core` ledger entry and four application tables with the read-only SQL in [[phases/Phase-03-Database-Storage]]. Stop for unexpected schemas, CLI setup failure, TLS failure or a mismatch in migration status. Rehearse restore in an approved environment. Do not use reset, schema push or any automatic database rollback. If private registration testing is separately authorized, the migration owner can apply `GRANT SELECT, INSERT ON public.participants TO rio_runtime;` and verify both grants without widening other permissions. [Prisma migration deploy](https://www.prisma.io/docs/cli/v7/migrate/deploy) · [Prisma engine TLS options](https://prisma.github.io/prisma-engines/doc/quaint/pooled/index.html)

### 6. Deploy the backend privately with systemd

**Manual.** Approve secret storage, service identity, host configuration and restart. Follow the proposal above for the structured RDS runtime settings and systemd credential directives. Keep `DATABASE_URL` and `MIGRATION_DATABASE_URL` out of the RDS service.

**Codex after approval.** Verify ownership and permissions, then install the unit with an unprivileged account. Run Node from the pinned installation. Promote the reviewed release pointer only after validation and record its previous target. On a new host, create the service user and secret file once:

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
ExecStart=/opt/rio-node24/bin/node dist/server.js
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

### 9. Approve and test cloud registration separately

**Manual.** Approve a synthetic-only Sydney registration test, its database grants, the access path, which operator can run it and how test data is retained. The current backend mounts registrations only in development with the opt-in flag, a loopback origin and a loopback database. It rejects a direct RDS target in that mode. The current rate limit and Origin check are local safeguards. They cannot provide tester authentication.

**Codex after approval.** Design a separately gated test service on loopback port 4001 and use existing authorized SSH tunneling. Keep the public service in production mode with no registration route. Plan a separate acceptance test for any authenticated Vercel preview, with access controls at the API as well as UI and no production front-end change. Example tunnel for the private option, from the workstation:

```bash
ssh -N -L 127.0.0.1:4401:127.0.0.1:4001 '<approved-ssh-user>@<approved-ec2-host>'
```

Test genuine HTTP 201 and persisted synthetic ID, duplicate 409, failure handling and rollback plan. Independently confirm public HTTPS registration still returns 404 and the live Vercel form remains disabled. Registration enablement, OTP, weekly submissions and participant image uploads remain separate decisions.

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
