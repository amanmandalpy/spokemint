#!/usr/bin/env bash
set -euo pipefail

BACKUP_DIR="${BACKUP_DIR:-/var/backups/spokemint}"
RETENTION_DAYS="${RETENTION_DAYS:-14}"
TIMESTAMP="$(date -u +%Y%m%d_%H%M%S)"
TARGET_FILE="${BACKUP_DIR}/spokemint_${TIMESTAMP}.sql.gz"
TMP_FILE="${TARGET_FILE}.tmp"

mkdir -p "$BACKUP_DIR"
chmod 700 "$BACKUP_DIR"

cleanup_tmp() {
  rm -f "$TMP_FILE"
}
trap cleanup_tmp EXIT

# Dump consistently without blocking reads and compress atomically
docker compose exec -T postgres pg_dump -U "${POSTGRES_USER:-spokemint}" -d "${POSTGRES_DB:-spokemint}" --no-owner --no-privileges \
  | gzip -9 > "$TMP_FILE"

# Verify gzip stream integrity & non-empty payload before promoting
gzip -t "$TMP_FILE"
if [[ ! -s "$TMP_FILE" ]]; then
  echo "ERROR: Generated backup file is empty." >&2
  exit 1
fi

mv "$TMP_FILE" "$TARGET_FILE"
chmod 600 "$TARGET_FILE"
sha256sum "$TARGET_FILE" > "${TARGET_FILE}.sha256"
chmod 600 "${TARGET_FILE}.sha256"

# Prune old archives and checksum manifests beyond RETENTION_DAYS
find "$BACKUP_DIR" -name "spokemint_*.sql.gz" -mtime +"$RETENTION_DAYS" -delete
find "$BACKUP_DIR" -name "spokemint_*.sql.gz.sha256" -mtime +"$RETENTION_DAYS" -delete

echo "Verified backup completed: ${TARGET_FILE}"
