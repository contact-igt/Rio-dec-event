#!/usr/bin/env bash
set -euo pipefail
set +x
umask 077
[[ $EUID = 0 && $# = 2 ]]
inventory=$1
recovery=$2
expected_inventory=/run/rio-handover-inventory.lqkq1asR
[[ "$inventory" = "$expected_inventory" && -f "$inventory/backup.tsv" ]]
[[ "$(wc -l < "$inventory/backup.tsv")" = 31 ]]
release=/opt/rio-kolam/hosted-releases/official-competition-20261212
test "$(readlink -f /opt/rio-kolam/admin-current)" = "$release"
test "$(readlink -f /opt/rio-kolam/demo-current)" = "$release"
test -f /run/rio-official-cutover/backend-verified
exec 9>"$inventory/cleanup.lock"
flock -n 9
source /etc/rio-kolam/admin-live/service.env
export PGSSLMODE=verify-full PGSSLROOTCERT="$RIO_RDS_CA_FILE" PGCONNECT_TIMEOUT=8 PGPASSFILE=/dev/null
assert_recovery() {
  local age=$(( $(date -u +%s) - $(date -u -d "$recovery" +%s) ))
  (( age >= 0 && age < 1200 )) || { echo 'A fresh Sydney RDS recovery point is required.'; return 1; }
}
if [[ ! -f "$inventory/db-verified" ]]; then
assert_recovery
read -r -s -p 'Existing rio_migrator password (masked): ' password; echo
test -n "$password"
db() {
  PGPASSWORD="$password" psql -X -wAtq -v ON_ERROR_STOP=1 -h "$RIO_RDS_HOST" -U rio_migrator -d rio_kolam_client_demo "$@"
}
test "$(db -v recovery="$recovery" <<'SQL'
SELECT current_database()='rio_kolam_client_demo' AND current_user='rio_migrator'
  AND (SELECT ssl FROM pg_stat_ssl WHERE pid=pg_backend_pid())
  AND NOT EXISTS(SELECT FROM submissions WHERE status='RESERVED')
  AND greatest((SELECT max(updated_at) FROM participants),(SELECT max(updated_at) FROM submissions),
    (SELECT max(updated_at) FROM submission_images),(SELECT max(updated_at) FROM rounds),
    (SELECT max(updated_at) FROM competitions),(SELECT max(updated_at) FROM judge_scores),
    (SELECT max(recorded_at) FROM weekly_score_revisions),(SELECT max(recorded_at) FROM scored_shortlist_versions),
    (SELECT max(recorded_at) FROM competition_final_reviews),(SELECT max(published_at) FROM competition_final_publications),
    (SELECT max(requested_at) FROM returning_code_requests),(SELECT max(resolved_at) FROM returning_code_requests)) <= :'recovery'::timestamptz;
SQL
)" = t
db <<'SQL' > "$inventory/objects.current"
SELECT coalesce(s.competition_id::text,'legacy'),i.object_key
FROM submission_images i JOIN submissions s ON s.id=i.submission_id
UNION ALL SELECT x.competition_id::text,x.logo_object_key FROM competition_sponsors x WHERE x.logo_object_key IS NOT NULL
ORDER BY 1,2;
SQL
awk -F'|' -v root="$inventory" '{
  cmd="test -f " root "/removed-" $1
  if (system(cmd)!=0) print
}' "$inventory/objects.tsv" > "$inventory/objects.remaining"
cmp -s "$inventory/objects.remaining" "$inventory/objects.current"
db -c "SELECT md5(string_agg(md5(to_jsonb(j)::text),',' ORDER BY id)) FROM judges j" > "$inventory/roster.before"

purge() {
  local id=$1 name=$2 people=$3 submissions=$4 objects=$5 rounds=$6
  [[ ! -f "$inventory/removed-$id" ]] || return 0
  assert_recovery
  db -v scope="$id" -v expected_name="$name" -v approved='DELETE VERIFIED DEMO DATA' \
    -v recovery_point="$recovery" -v expected_participants="$people" -v expected_submissions="$submissions" \
    -v expected_objects="$objects" -v legacy_round_ids="$rounds" -f "$release/deploy/demo-competition-cleanup.sql"
  touch "$inventory/removed-$id"
}
purge 52872577-52c5-40f7-a50e-713f221dad20 abc 0 0 5 '{}'
purge 10fb71a6-591c-40ea-9ccc-1d33d98a8231 'kolam competetion' 2 2 4 '{}'
purge legacy 'Previous Sydney demo' 8 11 22 '{ac95911b-e341-4ffb-83a0-39ed5c6b0195,ef6b71e2-df4d-41fa-9e09-357646a8b863,79c3f00f-98c4-49df-9c54-a8ec06fc0a13}'

db -c "SELECT md5(string_agg(md5(to_jsonb(j)::text),',' ORDER BY id)) FROM judges j" > "$inventory/roster.after"
cmp -s "$inventory/roster.before" "$inventory/roster.after"
test "$(db -c 'SELECT NOT EXISTS(SELECT FROM participants) AND NOT EXISTS(SELECT FROM submissions)
 AND NOT EXISTS(SELECT FROM submission_images) AND NOT EXISTS(SELECT FROM competitions)
 AND NOT EXISTS(SELECT FROM competition_sponsors) AND NOT EXISTS(SELECT FROM rounds)
 AND NOT EXISTS(SELECT FROM returning_code_requests) AND NOT EXISTS(SELECT FROM weekly_score_revisions)
 AND NOT EXISTS(SELECT FROM final_result_versions)')" = t
unset password
touch "$inventory/db-verified"
fi
printf 'SQL cleanup verified. The demo now has zero participants, submissions, photos, competitions and rounds. The judge roster matches.\n'

bucket=rio-kolam-submissions-dev-sydney
attrs=(--bucket "$bucket" --region ap-southeast-2 --expected-bucket-owner "$RIO_ADMIN_BUCKET_OWNER")
unset AWS_PAGER
deleted=0
while IFS='|' read -r _scope key backup expected; do
  [[ "$key" =~ ^private-photo-tests/[a-zA-Z0-9/._-]+$ && "$key" != private-photo-tests/official/* &&
     "$backup" == "private-photo-tests/handover-recovery/20261212/${key#private-photo-tests/}" ]] || exit 1
  saved=$(aws s3api head-object "${attrs[@]}" --key "$backup" --query '[ETag,ContentLength]' --output text)
  [[ "$saved" == "$expected" ]] || { echo 'Backup identity changed. Stop S3 cleanup.'; exit 1; }
  if current=$(aws s3api head-object "${attrs[@]}" --key "$key" --query '[ETag,ContentLength]' --output text 2>"$inventory/head-status"); then
    [[ "$current" == "$saved" ]] || { echo 'Source object altered. Stop S3 cleanup.'; exit 1; }
  else
    grep -Eq 'An error occurred \(40[34]\)' "$inventory/head-status"
  fi
  aws s3api delete-object "${attrs[@]}" --key "$key" >/dev/null
  if aws s3api head-object "${attrs[@]}" --key "$key" >/dev/null 2>"$inventory/head-status"; then
    echo 'Source still readable after deletion. Stop S3 cleanup.'; exit 1
  fi
  grep -Eq 'An error occurred \(40[34]\)' "$inventory/head-status"
  printf '%s\n' "$key" >> "$inventory/reconciled-keys"
  deleted=$((deleted+1))
done < "$inventory/backup.tsv"
[[ "$deleted" = 31 ]]
printf 'S3 verified: 31 approved source keys absent or unreadable and all 31 recovery copies retained.\n'
