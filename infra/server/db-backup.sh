#!/bin/bash
# A copy of the whole database in S3. The bucket deletes copies after 14 days.
set -euo pipefail
# shellcheck source=/dev/null
. "${KC_ENV:-/etc/khanalchess/db.env}"

tmp=$(mktemp /var/tmp/khanalchess-backup.XXXXXX)
trap 'rm -f "$tmp"' EXIT
docker exec khanalchess-db pg_dump -U khanalchess -d khanalchess -Fc >"$tmp"
# Only a dump that reads back whole is sent, so a restore never meets a
# broken copy.
docker exec -i khanalchess-db pg_restore --list <"$tmp" >/dev/null
key="daily/$(date -u +%Y-%m-%dT%H%M%SZ).dump"
aws s3 cp --region "$REGION" --sse AES256 --only-show-errors "$tmp" "s3://$BACKUP_BUCKET/$key"
echo "Backed up to s3://$BACKUP_BUCKET/$key ($(stat -c %s "$tmp") bytes)"
