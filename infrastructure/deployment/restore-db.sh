#!/usr/bin/env bash
set -euo pipefail

if [[ $# -lt 1 ]]; then
  echo "Usage: $0 <path-to-spokemint_YYYYMMDD_HHMMSS.sql.gz> [--confirm-restore]" >&2
  exit 1
fi

ARCHIVE_PATH="$1"
CONFIRM_FLAG="${2:-}"

if [[ ! -f "$ARCHIVE_PATH" ]]; then
  echo "ERROR: Archive not found: $ARCHIVE_PATH" >&2
  exit 1
fi

if [[ -f "${ARCHIVE_PATH}.sha256" ]]; then
  echo "Verifying SHA-256 checksum..."
  sha256sum -c "${ARCHIVE_PATH}.sha256"
else
  echo "WARNING: No .sha256 file found alongside $ARCHIVE_PATH; running gzip check only."
fi

gzip -t "$ARCHIVE_PATH"

if [[ "$CONFIRM_FLAG" != "--confirm-restore" ]]; then
  echo "Dry-run integrity verification PASSED. Re-run with --confirm-restore during maintenance window to restore."
  exit 0
fi

echo "Stopping application writers (backend & celery workers) before restore..."
docker compose stop backend celery || true

echo "Restoring PostgreSQL database inside single transaction..."
gunzip -c "$ARCHIVE_PATH" | docker compose exec -T postgres psql \
  -U "${POSTGRES_USER:-spokemint}" \
  -d "${POSTGRES_DB:-spokemint}" \
  --single-transaction -v ON_ERROR_STOP=1

echo "Running Django migrations & system check post-restore..."
docker compose up -d backend celery
docker compose exec -T backend python manage.py migrate --noinput
docker compose exec -T backend python manage.py check

echo "Disaster recovery restore completed successfully."
