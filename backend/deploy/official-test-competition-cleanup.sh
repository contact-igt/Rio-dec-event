#!/usr/bin/env bash
set -Eeuo pipefail
set +x
umask 077
[[ $EUID = 0 && $# = 1 && -t 0 ]]
recovery=$1
stage=$(cd -- "$(dirname -- "$0")" && pwd -P)
exec 9>"$stage/cleanup.lock"
flock -n 9
[[ ! -e $stage/db-committed ]]

fresh_recovery() {
  local seconds
  seconds=$(( $(date +%s) - $(date -d "$recovery" +%s) ))
  (( seconds >= 0 && seconds < 1200 ))
}
fresh_recovery
(cd "$stage" && sha256sum -c SHA256SUMS)
source /etc/rio-kolam/admin-live/service.env
export PGSSLMODE=verify-full PGSSLROOTCERT="$RIO_RDS_CA_FILE" PGCONNECT_TIMEOUT=8 PGPASSFILE=/dev/null
pid=$(systemctl show -p MainPID --value rio-kolam-demo-photo)
bucket=$(tr '\000' '\n' < "/proc/$pid/environ" | awk -F= '$1=="RIO_DEMO_S3_BUCKET" {print $2}')
[[ "$bucket" =~ ^[a-z0-9.-]+$ ]]
cli=(aws s3api --region ap-southeast-2 --no-cli-pager)

node --input-type=commonjs - "$stage" > "$stage/exact-objects.tsv" <<'JS'
const {readFileSync}=require('node:fs');
const {join}=require('node:path');
const assert=require('node:assert/strict');
const stage=process.argv[2];
const manifest=JSON.parse(readFileSync(join(stage,'manifest.json'),'utf8'));
const backups=readFileSync(join(stage,'mapping.verified.jsonl'),'utf8').trim().split('\n').map(JSON.parse);
backups.push(...JSON.parse(readFileSync(join(stage,'test-logos.verified.json'),'utf8')));
const wanted=manifest.flatMap(scope=>[...scope.images,...scope.logos]);
assert.equal(wanted.length,82);
assert.equal(backups.length,82);
assert.equal(new Set(wanted.map(row=>row.key)).size,82);
assert.equal(new Set(backups.map(row=>row.destination)).size,82);
const byId=new Map(backups.map(row=>[row.id,row]));
for(const row of wanted){
  const backup=byId.get(row.id);
  assert.ok(backup && row.key===backup.key && row.competitionId===backup.competitionId);
  assert.match(row.key,/^private-photo-tests\/[A-Za-z0-9._/-]+$/);
  assert.ok(!row.key.includes('..') && !row.key.startsWith('private-photo-tests/handover-recovery/'));
  assert.match(backup.destination,/^private-photo-tests\/handover-recovery\/20261215-official-test-scopes\/[A-Za-z0-9/-]+$/);
  assert.match(backup.etag,/^"[a-f0-9-]+"$/);
  assert.ok(Number.isSafeInteger(backup.bytes) && backup.bytes>0);
  console.log([row.key,backup.destination,backup.etag,backup.bytes].join('\t'));
}
JS

check_object() {
  local observed
  observed=$("${cli[@]}" head-object --bucket "$bucket" --key "$1" --query '[ETag,ContentLength,ServerSideEncryption]' --output text)
  [[ "$observed" == "$2"$'\t'"$3"$'\t'AES256 ]]
}
while IFS=$'\t' read -r key copy etag bytes; do
  check_object "$key" "$etag" "$bytes"
  check_object "$copy" "$etag" "$bytes"
done < "$stage/exact-objects.tsv"
fresh_recovery

read -r -s -p 'Existing rio_migrator password (masked): ' password
printf '\n'
[[ -n $password ]]
fresh_recovery
PGPASSWORD="$password" psql -X -wAtq -v ON_ERROR_STOP=1 -h "$RIO_RDS_HOST" -U rio_migrator -d rio_kolam \
  -v manifest="$(cat "$stage/manifest.json")" -v recovery_point="$recovery" \
  -v approved='DELETE VERIFIED OFFICIAL TEST SCOPES' -f "$stage/official-test-competition-cleanup.sql"
unset password
date -u +%FT%TZ > "$stage/db-committed"

while IFS=$'\t' read -r key copy etag bytes; do
  check_object "$copy" "$etag" "$bytes"
  "${cli[@]}" delete-object --bucket "$bucket" --key "$key" --if-match "$etag" >/dev/null
  if "${cli[@]}" head-object --bucket "$bucket" --key "$key" > /dev/null 2> "$stage/head-source.err"; then
    echo 'Source cleanup requires inspection. The current key is still readable.' >&2
    exit 1
  fi
  grep -Eq '\(404\)|\(403\)' "$stage/head-source.err"
  printf '%s\n' "$key" >> "$stage/deleted-source-keys"
done < "$stage/exact-objects.tsv"
[[ $(wc -l < "$stage/deleted-source-keys") = 82 ]]
echo 'Production test database cleanup and deletion of 82 backed-up source objects completed.'
