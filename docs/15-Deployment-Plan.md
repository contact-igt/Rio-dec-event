# Deployment plan

> See [[20-Approval-Gates]] for approved scope and current status.

The company Vercel frontend is deployed per the user. The Sydney development infrastructure is provisioned and manually verified per the user. Application setup and deployment await review. The checklist below records the baseline and remaining gates.

## Sydney setup reported verified

Sydney (`ap-southeast-2`) is supervisor-approved for temporary cloud development. Mumbai (`ap-south-1`) is the intended future region once access and approval are available. Local PostgreSQL remains the local development path. Sydney testing uses synthetic data. Plan a separate Mumbai cutover and data-residency review before any real participant data is moved or collected.

| Component | Reported configuration and checks |
|---|---|
| EC2 `rio-kolam-backend` | `t3.micro`, Ubuntu Server 24.04 LTS, 20 GiB gp3. Instance checks 3/3 passed and SSH verified. PostgreSQL client 16.15 and AWS CLI v2 installed. `rio-kolam-ec2-role` attached. |
| RDS `rio-kolam-db` | PostgreSQL 17.12 on `db.t4g.micro`, database `rio_kolam`, administrative role `rio_admin`, port 5432, 20 GiB gp2, private endpoint, one-day backup retention under current plan. EC2 security-group access and login with certificate and hostname verification succeeded. The database and administrator identity were confirmed. Application tables are pending. |
| S3 `rio-kolam-submissions-dev-sydney` | Sydney, private, public access blocked, SSE-S3 and ACLs disabled. `rio-kolam-s3-access-policy` attached via `rio-kolam-ec2-role`. STS verified role authentication, and S3 upload, read and delete passed from EC2. Temporary objects were cleaned up. No permanent access keys were created. |

These are user-reported results. The infrastructure preparation review used local repository and documentation evidence.

## Sequential integration runbook

All commands below are for a later approved change window. Shell examples use Bash on EC2 unless marked workstation or SQL. Values in angle brackets are placeholders. Stop at any failed check. Confirm the owner and approved scope before proceeding to the next step.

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

**Manual.** Approve secret storage, service identity, host configuration and restart. Use the company secret mechanism. If permitted for development, provision a root-owned mode 0600 `/etc/rio-kolam/backend.env` using `sudoedit`, outside Git. Populate `DATABASE_URL` privately using the `rio_runtime` credential, URL-encoded components, the actual RDS hostname and pg adapter options `schema=public`, `sslmode=verify-full` and `sslrootcert` pointing to the absolute CA file. Never put the migration URL, AWS access keys or any DB credentials into the frontend or Vercel. Set `NODE_ENV=production`, `PORT=4000` and `ENABLE_LOCAL_REGISTRATION=false`. Leave `FRONTEND_ORIGIN` unset until the exact approved HTTPS origin is needed and available.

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
