#!/bin/bash
# PostgreSQL in a container, its files on the database disk. No port is
# published: only containers on the khanalchess network can reach it.
set -euo pipefail
# shellcheck source=/dev/null
. "${KC_ENV:-/etc/khanalchess/db.env}"

POSTGRES_PASSWORD=$(aws ssm get-parameter --region "$REGION" --with-decryption \
  --name /khanalchess/db/password --query Parameter.Value --output text)
export POSTGRES_PASSWORD
docker network inspect khanalchess >/dev/null 2>&1 || docker network create khanalchess >/dev/null
docker rm -f khanalchess-db >/dev/null 2>&1 || true

# Small settings: the server has 1 GB of memory, shared with the API.
exec docker run --rm --name khanalchess-db --network khanalchess \
  --shm-size 128m \
  -v /var/lib/khanalchess-db/data:/var/lib/postgresql/data \
  -e POSTGRES_USER=khanalchess -e POSTGRES_DB=khanalchess -e POSTGRES_PASSWORD \
  "$POSTGRES_IMAGE" \
  -c shared_buffers=64MB -c effective_cache_size=256MB \
  -c work_mem=4MB -c maintenance_work_mem=32MB \
  -c max_connections=40 -c max_wal_size=256MB
