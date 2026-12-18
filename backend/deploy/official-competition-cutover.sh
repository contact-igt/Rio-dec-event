#!/usr/bin/env bash
set -euo pipefail
set +x
umask 077
[[ $EUID = 0 && ( $# = 2 || $# = 3 && ( $3 = resume || $3 = activate ) ) ]]
mode=${3:-initial}
candidate=$1
recovery=$2
root=/opt/rio-kolam
release=$root/hosted-releases/official-competition-20261212
state=/run/rio-official-cutover
credentials=/etc/rio-kolam/official
base=/etc/systemd/system
units=(rio-kolam-admin rio-kolam-demo-photo rio-kolam-demo-website)
install -d -m 0700 "$state"
exec 9>"$state/lock"
flock -n 9
source /etc/rio-kolam/admin-live/service.env
export PGSSLMODE=verify-full PGSSLROOTCERT="$RIO_RDS_CA_FILE" PGCONNECT_TIMEOUT=8 PGPASSFILE=/dev/null
assert_recovery() {
  local age=$(( $(date -u +%s) - $(date -u -d "$recovery" +%s) ))
  (( age >= 0 && age < 1200 )) || { echo 'The RDS recovery point is outside the 20-minute window.'; return 1; }
}
assert_recovery
test -s "$candidate/dist/private-registration-server.js"
test -s "$candidate/deploy/official-competition-grants.sql"
if [[ "$mode" == initial ]]; then
  test ! -e "$release"
  test ! -e "$credentials"
else
  test -s "$release/dist/admin-server.js"
  test -s "$credentials/judging-password"
  test -s "$state/official-rounds.before"
fi
for unit in "${units[@]}"; do test ! -e "$base/$unit.service.d/99-official.conf"; systemctl is-active --quiet "$unit"; done
baseline=$(systemctl show -p MainPID --value rio-kolam-backend)
old_admin=$(readlink -f "$root/admin-current")
old_demo=$(readlink -f "$root/demo-current")
test "$old_admin" = "$old_demo"
if [[ "$mode" != activate ]]; then
read -r -s -p 'Existing rio_admin DBA password (masked): ' dba_password; echo
test -n "$dba_password"
dba() {
  local database=$1; shift
  PGPASSWORD="$dba_password" psql -X -wAtq -v ON_ERROR_STOP=1 -h "$RIO_RDS_HOST" -U rio_admin -d "$database" "$@"
}
migrator() {
  PGPASSWORD="$migration_password" psql -X -wAtq -v ON_ERROR_STOP=1 -h "$RIO_RDS_HOST" -U rio_migrator -d rio_kolam "$@"
}
if [[ "$mode" == initial ]]; then
read -r -s -p 'Existing rio_migrator password (masked): ' migration_password; echo
test -n "$migration_password"
test "$(migrator -c "SELECT current_database()='rio_kolam' AND current_user='rio_migrator' AND
  (SELECT ssl FROM pg_stat_ssl WHERE pid=pg_backend_pid()) AND
  NOT EXISTS(SELECT FROM _prisma_migrations WHERE finished_at IS NULL AND rolled_back_at IS NULL)")" = t
test "$(dba rio_kolam -v recovery="$recovery" <<'SQL'
SELECT current_user='rio_admin' AND (SELECT ssl FROM pg_stat_ssl WHERE pid=pg_backend_pid())
  AND NOT EXISTS(SELECT FROM public.participants) AND NOT EXISTS(SELECT FROM public.submissions)
  AND NOT EXISTS(SELECT FROM public.submission_images) AND to_regclass('public.competitions') IS NULL
  AND (SELECT count(*) FROM public.rounds)=3
  AND greatest((SELECT max(updated_at) FROM public.rounds),(SELECT max(updated_at) FROM public.judges)) <= :'recovery'::timestamptz
  AND NOT EXISTS(SELECT FROM pg_roles WHERE rolname LIKE 'rio_official_%');
SQL
)" = t
dba rio_kolam -c "SELECT md5(string_agg(to_jsonb(r)::text,',' ORDER BY id)) FROM public.rounds r" > "$state/official-rounds.before"
dba rio_kolam_client_demo -c "SELECT count(*) FROM public.judges WHERE active" | grep -qx 1
dba rio_kolam_client_demo -c "COPY (SELECT id,name,email,salt,password_hash,active,session_version,created_at,updated_at FROM public.judges WHERE active) TO STDOUT" > "$state/judge-verifier"
trap 'rm -f "$state/judge-verifier"' EXIT
assert_recovery

install -d -m 0755 "$release"
for item in dist models assets deploy prisma prisma.config.ts package.json package-lock.json; do cp -a "$candidate/$item" "$release/$item"; done
chown -hR root:root "$release"
chmod -R go-w "$release"
ln -s "$(readlink -f "$old_admin/node_modules")" "$release/node_modules"
cd "$release"
export RIO_OFFICIAL_MIGRATION_HOST="$RIO_RDS_HOST"
export MIGRATION_DATABASE_URL="$(printf '%s' "$migration_password" | /usr/bin/node -e '
const u=new URL("postgresql://"+process.env.RIO_OFFICIAL_MIGRATION_HOST+":5432/rio_kolam");
u.username="rio_migrator";u.password=encodeURIComponent(require("node:fs").readFileSync(0,"utf8"));
u.search=new URLSearchParams({schema:"public",sslmode:"require",sslaccept:"strict",sslcert:process.env.PGSSLROOTCERT});process.stdout.write(u.href);')"
npm run db:migrate
npm exec -- prisma migrate status
unset MIGRATION_DATABASE_URL RIO_OFFICIAL_MIGRATION_HOST
install -d -m 0700 "$credentials"
for label in admin judging photo; do openssl rand -hex 32 > "$credentials/$label-password"; done
openssl rand -base64 32 | tr '+/' '-_' | tr -d '=' > "$credentials/operator-token"
openssl rand -base64 32 | tr '+/' '-_' | tr -d '=' > "$credentials/returning-key"
{
  printf 'BEGIN;\n'
  for pair in admin:admin_reader judging:judging_writer photo:photo_writer; do
    role="rio_official_${pair#*:}"
    printf "CREATE ROLE %s NOLOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS PASSWORD '%s';\n" \
      "$role" "$(cat "$credentials/${pair%:*}-password")"
  done
  printf 'COMMIT;\n'
} | dba rio_kolam
migrator -f "$release/deploy/official-competition-grants.sql"
if [[ "$(dba rio_kolam -c 'SELECT count(*) FROM public.judges')" == 0 ]]; then
  dba rio_kolam -c 'COPY public.judges (id,name,email,salt,password_hash,active,session_version,created_at,updated_at) FROM STDIN' < "$state/judge-verifier"
else
  test "$(dba rio_kolam -c "COPY (SELECT id,name,email,salt,password_hash,active,session_version,created_at,updated_at FROM public.judges WHERE active) TO STDOUT" | sha256sum | cut -d' ' -f1)" = "$(sha256sum "$state/judge-verifier" | cut -d' ' -f1)"
fi
rm -f "$state/judge-verifier"
else
  test "$(dba rio_kolam -c "SELECT current_database()='rio_kolam' AND current_user='rio_admin'
    AND (SELECT ssl FROM pg_stat_ssl WHERE pid=pg_backend_pid())
    AND EXISTS(SELECT FROM _prisma_migrations WHERE migration_name='20261211050000_competition_handover' AND finished_at IS NOT NULL)
    AND NOT EXISTS(SELECT FROM _prisma_migrations WHERE finished_at IS NULL AND rolled_back_at IS NULL)
    AND NOT EXISTS(SELECT FROM participants) AND NOT EXISTS(SELECT FROM submissions)
    AND NOT EXISTS(SELECT FROM submission_images) AND NOT EXISTS(SELECT FROM competitions)
    AND (SELECT count(*) FROM pg_roles WHERE rolname IN ('rio_official_admin_reader','rio_official_judging_writer','rio_official_photo_writer'))=3")" = t
  judge_hash_sql="SELECT md5(string_agg(md5(to_jsonb(j)::text),',' ORDER BY id)) FROM public.judges j WHERE active"
  test "$(dba rio_kolam -c "$judge_hash_sql")" = "$(dba rio_kolam_client_demo -c "$judge_hash_sql")"
fi
dba rio_kolam -c "SELECT md5(string_agg((to_jsonb(r)-'competition_id'-'competition_scope')::text,',' ORDER BY id)) FROM public.rounds r" > "$state/official-rounds.after"
cmp -s "$state/official-rounds.before" "$state/official-rounds.after"
test "$(dba rio_kolam -c 'SELECT count(*) FROM public.competitions')" = 0
dba rio_kolam <<'SQL'
BEGIN;
ALTER ROLE rio_official_admin_reader LOGIN;
ALTER ROLE rio_official_judging_writer LOGIN;
ALTER ROLE rio_official_photo_writer LOGIN;
COMMIT;
SQL
unset migration_password dba_password

{
  printf 'RIO_RDS_HOST=%s\nRIO_RDS_CA_FILE=%s\n' "$RIO_RDS_HOST" "$RIO_RDS_CA_FILE"
  cat <<'ENV'
NODE_ENV=production
RIO_RDS_STAGE=official
RIO_RDS_REGION=ap-southeast-2
RIO_RDS_DATABASE=rio_kolam
RIO_CLIENT_WORKFLOW=true
RIO_WEEKLY_SCORING=true
RIO_REUSABLE_COMPETITION_ENABLED=true
RIO_EVENT_PUBLICATION_ENABLED=true
RIO_EVENT_CERTIFICATES=winners
RIO_EVENT_PARTICIPANT_UPDATES_ENABLED=true
RIO_PRIVATE_DEMO_FLEXIBLE_SYNTHETIC=false
ENV
} > "$credentials/common.env"
else
  cmp -s "$state/official-rounds.before" "$state/official-rounds.after"
  grep -qx 'RIO_RDS_STAGE=official' "$credentials/common.env"
  grep -qx 'RIO_RDS_DATABASE=rio_kolam' "$credentials/common.env"
fi
make_dropin() {
  local unit=$1; shift
  {
    printf '[Service]\nEnvironmentFile=%s/common.env\n' "$credentials"
    printf 'UnsetEnvironment=RIO_PASSWORDLESS_DEMO_UNTIL RIO_PRIVATE_REGISTRATION_EXPIRES_AT RIO_PRIVATE_REGISTRATION_FIXTURES_FILE RIO_PRIVATE_DEMO_ROUND_IDS RIO_PRIVATE_PHOTO_ROUND_ID\n'
    printf 'LoadCredential=\n'
    printf 'LoadCredential=%s\n' "$@"
  } > "$base/$unit.service.d/99-official.conf"
}
restore() {
  local rc=$?
  if [[ "$rc" != 0 ]]; then
    systemctl stop "${units[@]}" || true
    for unit in "${units[@]}"; do rm -f "$base/$unit.service.d/99-official.conf"; done
    ln -sfn "$old_admin" "$root/admin-current"
    ln -sfn "$old_demo" "$root/demo-current"
    systemctl daemon-reload
    systemctl start "${units[@]}" || true
    echo 'Original Sydney service configuration restored. Applied official migrations and isolated roles are retained.'
  fi
}
assert_recovery
trap restore EXIT
systemctl stop "${units[@]}"
make_dropin rio-kolam-admin account:/etc/rio-kolam/admin-live/account.json \
  candidate-account:/etc/rio-kolam/admin-live/rio-hospital-candidate.json db-password:"$credentials/admin-password" \
  judging-db-password:"$credentials/judging-password" proxy-token:/etc/rio-kolam/admin-live/proxy-token
make_dropin rio-kolam-demo-photo db-password:"$credentials/photo-password" operator-token:"$credentials/operator-token"
make_dropin rio-kolam-demo-website operator-token:"$credentials/operator-token" returning-key:"$credentials/returning-key" \
  proxy-token:/etc/rio-kolam/demo-website/proxy-token
for name in admin-current demo-current; do
  ln -s "$release" "$root/$name.official-next"
  mv -T "$root/$name.official-next" "$root/$name"
done
systemctl daemon-reload
systemd-analyze verify "${units[@]/%/.service}"
systemctl start "${units[@]}"
for attempt in {1..20}; do
  if /usr/bin/node "$release/deploy/verify-official-profile.mjs"; then break; fi
  (( attempt < 20 )) || exit 1
  sleep 1
done
test "$(systemctl show -p MainPID --value rio-kolam-backend)" = "$baseline"
test "$(curl -fsS http://127.0.0.1:4000/api/ready)" = '{"status":"ready"}'
printf 'verified\n' > "$state/backend-verified"
echo 'Official Sydney profile verified with no active competition. Port 4000 remained ready.'
