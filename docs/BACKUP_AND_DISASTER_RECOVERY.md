# Spokemint Backup & Disaster Recovery Runbook

## 1. Recovery Objectives & Data Classification
- **Ephemeral Chat & Media (`PERSIST_MESSAGES=False`)**: Private text messages and WebRTC voice/video media are intentionally NOT stored on disk or backed up, honoring Spokemint's ephemeral privacy guarantee.
- **Persistent Core State**: User accounts, consent records, moderation cases, bans, subscriptions, payments, community rooms, friendships, and audit logs.
- **Target RPO / RTO** (when automated daily/hourly cron + off-host replication are enabled in production):
  - **PostgreSQL**: RPO <= 24 hours (daily dump, or <= 15 minutes with managed PITR/WAL archiving), RTO <= 30 minutes.
  - **Redis**: Ephemeral matchmaking queues & rate-limit counters rebuild naturally upon client reconnect (`<= 1 minute` RTO).

## 2. Production PostgreSQL Backup & Restore
### Automated Encrypted Backup (`infrastructure/deployment/backup-db.sh`)
- Uses `pg_dump --no-owner --no-privileges | gzip -9` to a `.tmp` staging file.
- Validates archive integrity via `gzip -t` and non-zero size check.
- Writes a `.sha256` manifest (`chmod 600`) and rotates backups older than `RETENTION_DAYS` (default `14`).
- Production recommendation: copy backups off-host immediately to restricted object storage (S3/R2 with SSE-KMS and Object Lock) and ensure `.env` secrets are stored separately in a dedicated secrets vault.

### Verified Restore Drill (`infrastructure/deployment/restore-db.sh`)
- Dry-run checksum & stream check:
  ```bash
  ./infrastructure/deployment/restore-db.sh /var/backups/spokemint/spokemint_20261228_000000.sql.gz
  ```
- Maintenance-window full restore:
  ```bash
  ./infrastructure/deployment/restore-db.sh /var/backups/spokemint/spokemint_20261228_000000.sql.gz --confirm-restore
  ```
  This stops writers (`backend`, `celery`), checks SHA-256 + gzip integrity, restores in `--single-transaction -v ON_ERROR_STOP=1`, runs `manage.py migrate --noinput`, and executes `manage.py check`.

## 3. Local Staging SQLite Online Backup & DR Verification (`sqlite_dr.py`)
For local/staging environments running SQLite WAL mode:
```powershell
.\.venv\Scripts\python.exe infrastructure\deployment\sqlite_dr.py backup --db db.sqlite3 --dir backups --keep 10
.\.venv\Scripts\python.exe infrastructure\deployment\sqlite_dr.py verify-restore --backup backups\<archive>.db
```
Uses Python's `sqlite3.Connection.backup()` API (safe during active WAL reads/writes), checks `PRAGMA integrity_check`, validates SHA-256 checksums, and performs an isolated temporary restore verification.
