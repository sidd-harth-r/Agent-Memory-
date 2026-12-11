#!/bin/sh
set -e

echo "[backend] Running Alembic database migrations..."
alembic upgrade head

echo "[backend] Starting Uvicorn..."
exec uvicorn app.main:app \
    --host 0.0.0.0 \
    --port 8000 \
    --workers "${UVICORN_WORKERS:-1}" \
    --proxy-headers \
    --forwarded-allow-ips="*"
