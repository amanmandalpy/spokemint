"""
Cross-platform SQLite Online Backup, Integrity Check, and Verified DR Tool.
Uses sqlite3.Connection.backup() so snapshots remain consistent even under active WAL writes.
"""
from __future__ import annotations

import argparse
import hashlib
import shutil
import sqlite3
import tempfile
from datetime import datetime, timezone
from pathlib import Path


def sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as fh:
        for chunk in iter(lambda: fh.read(65536), b""):
            h.update(chunk)
    return h.hexdigest()


def verify_sqlite_integrity(db_path: Path) -> list[str]:
    conn = sqlite3.connect(str(db_path))
    try:
        rows = conn.execute("PRAGMA integrity_check;").fetchall()
        return [r[0] for r in rows]
    finally:
        conn.close()


def create_backup(db_path: Path, backup_dir: Path, keep_last: int = 10) -> tuple[Path, str]:
    if not db_path.exists():
        raise FileNotFoundError(f"Source database not found: {db_path}")
    backup_dir.mkdir(parents=True, exist_ok=True)
    ts = datetime.now(timezone.utc).strftime("%Y%m%d_%H%M%SZ")
    out_file = backup_dir / f"spokemint_sqlite_{ts}.db"
    tmp_file = backup_dir / f"spokemint_sqlite_{ts}.db.tmp"

    src = sqlite3.connect(str(db_path))
    dst = sqlite3.connect(str(tmp_file))
    try:
        with dst:
            src.backup(dst, pages=256)
    finally:
        dst.close()
        src.close()

    integrity = verify_sqlite_integrity(tmp_file)
    if integrity != ["ok"]:
        tmp_file.unlink(missing_ok=True)
        raise RuntimeError(f"SQLite backup integrity_check failed: {integrity}")

    tmp_file.replace(out_file)
    digest = sha256_file(out_file)
    (out_file.with_suffix(".db.sha256")).write_text(f"{digest}  {out_file.name}\n", encoding="utf-8")

    # Prune old snapshots beyond keep_last
    archives = sorted(backup_dir.glob("spokemint_sqlite_*.db"), reverse=True)
    for stale in archives[keep_last:]:
        stale.unlink(missing_ok=True)
        stale.with_suffix(".db.sha256").unlink(missing_ok=True)

    return out_file, digest


def verify_and_test_restore(backup_file: Path, restore_target: Path | None = None) -> dict:
    sha_file = backup_file.with_suffix(".db.sha256")
    actual_sha = sha256_file(backup_file)
    expected_sha = None
    if sha_file.exists():
        expected_sha = sha_file.read_text(encoding="utf-8").strip().split()[0]
        if expected_sha != actual_sha:
            raise RuntimeError("SHA-256 checksum mismatch on backup archive.")

    with tempfile.TemporaryDirectory() as tmpdir:
        scratch_copy = Path(tmpdir) / "restore_probe.db"
        shutil.copy2(backup_file, scratch_copy)
        integrity = verify_sqlite_integrity(scratch_copy)
        if integrity != ["ok"]:
            raise RuntimeError(f"Scratch restore integrity_check failed: {integrity}")

        conn = sqlite3.connect(str(scratch_copy))
        try:
            tables = conn.execute(
                "SELECT count(*) FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%';"
            ).fetchone()[0]
        finally:
            conn.close()

    if restore_target is not None:
        restore_target.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(backup_file, restore_target)

    return {
        "backup_file": str(backup_file),
        "sha256": actual_sha,
        "checksum_verified": expected_sha == actual_sha if expected_sha else False,
        "integrity": "ok",
        "table_count": tables,
        "restored_to": str(restore_target) if restore_target else None,
    }


def main():
    parser = argparse.ArgumentParser(description="Spokemint SQLite Backup & DR Verification Tool")
    sub = parser.add_subparsers(dest="cmd", required=True)

    b = sub.add_parser("backup")
    b.add_argument("--db", default="db.sqlite3")
    b.add_argument("--dir", default="backups")
    b.add_argument("--keep", type=int, default=10)

    r = sub.add_parser("verify-restore")
    r.add_argument("--backup", required=True)
    r.add_argument("--target", default="")

    args = parser.parse_args()
    if args.cmd == "backup":
        path, digest = create_backup(Path(args.db), Path(args.dir), args.keep)
        print(f"BACKUP_OK file={path} sha256={digest}")
    elif args.cmd == "verify-restore":
        res = verify_and_test_restore(Path(args.backup), Path(args.target) if args.target else None)
        print(f"RESTORE_VERIFIED {res}")


if __name__ == "__main__":
    main()
