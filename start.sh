#!/bin/sh
# Start the API. On a real server, set RUN_MIGRATIONS=1 to apply
# new database migrations first. A failed migration stops the start.
set -e

if [ "$RUN_MIGRATIONS" = "1" ]; then
    python -m backend.migrate
fi

# --ws-max-size: the live socket's messages are small, so a bigger frame
# is refused before it is read into memory.
exec uvicorn backend.main:app --host 0.0.0.0 --port "${PORT:-8000}" \
    --ws-max-size 8192 --log-config backend/log_config.json
