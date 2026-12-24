#!/bin/bash
# Fills an empty database, once. A database that already has its tables is
# never touched. Otherwise it copies, in this order:
#   1. from the database named in the SSM parameter /khanalchess/db/import_from
#      (the old RDS database, while the move from RDS is under way);
#   2. from the newest backup in S3;
#   3. nothing: the database starts empty and the migrations make the tables.
set -euo pipefail
# shellcheck source=/dev/null
. "${KC_ENV:-/etc/khanalchess/db.env}"

local_psql() {
  docker exec -i khanalchess-db psql -U khanalchess -d khanalchess -X -v ON_ERROR_STOP=1 "$@"
}
restore() {
  # One transaction: after any error nothing is kept, and the script stops.
  docker exec -i khanalchess-db pg_restore -U khanalchess -d khanalchess \
    --no-owner --no-acl --single-transaction --exit-on-error
}

# Over TCP: on a new disk the image first runs a setup server on the socket
# only, and that one must not be mistaken for the real one.
ready() { docker exec khanalchess-db pg_isready -h 127.0.0.1 -U khanalchess -d khanalchess >/dev/null 2>&1; }
for _ in $(seq 1 90); do ready && break; sleep 2; done
ready || { echo "The database did not start" >&2; exit 1; }

if [ "$(local_psql -tAc "SELECT to_regclass('public.schema_migrations') IS NOT NULL")" = t ]; then
  echo "The database already has its tables: nothing to copy."
  exit 0
fi

# "Not found" is normal once the move is over. Any other error stops here,
# so a missing permission can never start an empty database by mistake.
if source=$(aws ssm get-parameter --region "$REGION" --name /khanalchess/db/import_from \
  --query Parameter.Value --output text 2>&1); then
  :
elif grep -q ParameterNotFound <<<"$source"; then
  source=""
else
  echo "Could not read /khanalchess/db/import_from: $source" >&2
  exit 1
fi

if [ -n "$source" ]; then
  echo "Copying the database from $source"
  PGPASSWORD=$(aws ssm get-parameter --region "$REGION" --with-decryption \
    --name /khanalchess/db/password --query Parameter.Value --output text)
  export PGPASSWORD
  docker run --rm -e PGPASSWORD -e PGSSLMODE=require "$POSTGRES_IMAGE" \
    pg_dump -h "$source" -U khanalchess -d khanalchess -Fc | restore
  echo "Copied from $source."
  exit 0
fi

# Keys are daily/<UTC time>.dump, so the last in name order is the newest.
newest=$(aws s3api list-objects-v2 --region "$REGION" --bucket "$BACKUP_BUCKET" \
  --prefix daily/ --query 'Contents[].Key' --output text | tr '\t' '\n' | sort | tail -n 1)
if [ -n "$newest" ] && [ "$newest" != None ]; then
  echo "Restoring the backup $newest"
  aws s3 cp --region "$REGION" --only-show-errors "s3://$BACKUP_BUCKET/$newest" - | restore
  echo "Restored $newest."
else
  echo "No database to copy and no backup: the database starts empty."
fi
