#!/usr/bin/env bash
#
# Dumps the Supabase Postgres database and uploads it to an encrypted restic
# repository hosted outside Supabase. Runs in .github/workflows/backup.yml and,
# with the same environment variables, from a laptop (see docs/infrastructure.md).
#
# Required environment:
#   SUPABASE_DB_URL    Postgres connection string (session pooler, IPv4)
#   RESTIC_REPOSITORY  e.g. s3:https://<account>.r2.cloudflarestorage.com/<bucket>/027apps
#   RESTIC_PASSWORD    repository passphrase (never commit it)
#   AWS_ACCESS_KEY_ID / AWS_SECRET_ACCESS_KEY  S3 credentials scoped to that bucket
#
# Optional:
#   KEEP_HOURLY|KEEP_DAILY|KEEP_WEEKLY|KEEP_MONTHLY  restic forget windows
#   KEEP_LAST                                        keep the last N snapshots
#   BACKUP_RESULT_FILE                               write {snapshot_id,size_bytes,duration_ms}
#
# With no KEEP_* the script keeps the historical policy (7 daily / 4 weekly /
# 12 monthly), so running it by hand still works without the panel (R12).
#
set -euo pipefail
umask 077

: "${SUPABASE_DB_URL:?SUPABASE_DB_URL is required}"
: "${RESTIC_REPOSITORY:?RESTIC_REPOSITORY is required}"
: "${RESTIC_PASSWORD:?RESTIC_PASSWORD is required}"

# Fixed host tag so retention does not fragment across ephemeral CI runners.
HOST_TAG="027apps-supabase"

workdir="$(mktemp -d)"
trap 'rm -rf "$workdir"' EXIT
dump="$workdir/027apps.dump"
started_at=$(date +%s)

echo "pg_dump: $(pg_dump --version)"
pg_dump --format=custom --no-owner --file "$dump" "$SUPABASE_DB_URL"

echo "Dump size: $(wc -c < "$dump" | tr -d ' ') bytes"

# Cheap integrity check: a truncated archive fails to list its TOC.
pg_restore --list "$dump" > /dev/null

# restic exits 10 when the repository does not exist yet; any other failure
# must abort instead of being mistaken for a first run.
set +e
restic snapshots > /dev/null 2>&1
restic_status=$?
set -e
if [ "$restic_status" -eq 10 ]; then
  echo "Initialising restic repository at ${RESTIC_REPOSITORY}"
  restic init
elif [ "$restic_status" -ne 0 ]; then
  echo "restic snapshots failed (exit ${restic_status}); not initialising." >&2
  exit "$restic_status"
fi

restic backup --host "$HOST_TAG" --tag postgres "$dump"

# The panel resolves the policy and sends it as KEEP_*; without any of them the
# historical 7/4/12 still applies. Then drop unreferenced packs.
forget=()
[ -n "${KEEP_HOURLY:-}" ] && forget+=(--keep-hourly "$KEEP_HOURLY")
[ -n "${KEEP_DAILY:-}" ] && forget+=(--keep-daily "$KEEP_DAILY")
[ -n "${KEEP_WEEKLY:-}" ] && forget+=(--keep-weekly "$KEEP_WEEKLY")
[ -n "${KEEP_MONTHLY:-}" ] && forget+=(--keep-monthly "$KEEP_MONTHLY")
[ -n "${KEEP_LAST:-}" ] && forget+=(--keep-last "$KEEP_LAST")
if [ "${#forget[@]}" -eq 0 ]; then
  forget=(--keep-daily 7 --keep-weekly 4 --keep-monthly 12)
fi
restic forget --host "$HOST_TAG" --group-by host "${forget[@]}" --prune

restic check

echo "Latest snapshots:"
restic snapshots --host "$HOST_TAG" --latest 1

# Optional machine-readable result for the workflow's report step. A laptop run
# without jq simply skips it.
if [ -n "${BACKUP_RESULT_FILE:-}" ] && command -v jq > /dev/null 2>&1; then
  # `--path` is what makes this the snapshot THIS run created: every run dumps
  # to a fresh mktemp path, and without it restic returns one entry per
  # historical path, oldest first.
  snapshot_id=$(restic snapshots --host "$HOST_TAG" --path "$dump" --json --latest 1 | jq -r '.[0].id // empty')
  size_bytes=$(wc -c < "$dump" | tr -d ' ')
  finished_at=$(date +%s)
  jq -n \
    --arg snapshot_id "$snapshot_id" \
    --argjson size_bytes "$size_bytes" \
    --argjson duration_ms "$(( (finished_at - started_at) * 1000 ))" \
    '{snapshot_id: $snapshot_id, size_bytes: $size_bytes, duration_ms: $duration_ms}' \
    > "$BACKUP_RESULT_FILE"
fi
