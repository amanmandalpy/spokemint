#!/usr/bin/env bash
set -euo pipefail

BACKUP_DIR="${BACKUP_DIR:-/var/backups/spokemint}"
TIMESTAMP="$(date +%Y%m%d_%H%M%S)"
mkdir -p "$BACKUP_DIR"

docker compose exec -T postgres pg_dump -U spokemint -d spokemint | gzip > "${BACKUP_DIR}/spokemint_${TIMESTAMP}.sql.gz"
find "$BACKUP_DIR" -name "spokemint_*.sql.gz" -mtime +14 -delete
echo "Backup completed: ${BACKUP_DIR}/spokemint_${TIMESTAMP}.sql.gz"
