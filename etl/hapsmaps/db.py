import argparse
import hashlib
import os
import re
from pathlib import Path

import psycopg

ROOT = Path(__file__).resolve().parents[2]
MIGRATIONS_DIR = ROOT / "db" / "migrations"
MIGRATION_NAME = re.compile(r"^(\d{4})_[a-z0-9_]+\.sql$")
LOCK_ID = 74657001


def database_url():
    url = os.environ.get("HAPSMAPS_DATABASE_URL")
    if not url:
        raise RuntimeError("HAPSMAPS_DATABASE_URL is not set")
    return url


def connect(url=None):
    return psycopg.connect(url or database_url(), autocommit=False)


def migration_files(directory=MIGRATIONS_DIR):
    files = []
    for path in sorted(Path(directory).glob("*.sql")):
        match = MIGRATION_NAME.match(path.name)
        if not match:
            raise ValueError(f"Bad migration file name: {path.name}")
        files.append((match.group(1), path))
    versions = [version for version, _ in files]
    if len(versions) != len(set(versions)):
        raise ValueError("Duplicate migration numbers")
    return files


def checksum(path):
    return hashlib.sha256(Path(path).read_bytes()).hexdigest()


def migrate(conn, directory=MIGRATIONS_DIR):
    applied_now = []
    with conn.transaction():
        conn.execute("SELECT pg_advisory_xact_lock(%s)", (LOCK_ID,))
        conn.execute(
            "CREATE TABLE IF NOT EXISTS public.schema_migrations ("
            "version text PRIMARY KEY, name text NOT NULL, checksum text NOT NULL, "
            "applied_at timestamptz NOT NULL DEFAULT now())"
        )
        applied = {row[0]: (row[1], row[2]) for row in conn.execute("SELECT version, name, checksum FROM public.schema_migrations")}
        for version, path in migration_files(directory):
            digest = checksum(path)
            if version in applied:
                name, stored = applied[version]
                if name != path.name or stored != digest:
                    raise RuntimeError(f"Applied migration {version} changed on disk ({path.name}); write a new migration instead")
                continue
            conn.execute(path.read_text())
            conn.execute(
                "INSERT INTO public.schema_migrations (version, name, checksum) VALUES (%s, %s, %s)",
                (version, path.name, digest),
            )
            applied_now.append(path.name)
    return applied_now


def main():
    parser = argparse.ArgumentParser(description="Apply database migrations in order.")
    parser.add_argument("command", choices=["migrate"])
    args = parser.parse_args()
    with connect() as conn:
        applied = migrate(conn)
    for name in applied:
        print(f"✅ {name}")
    print(f"Migrations applied: {len(applied)}")


if __name__ == "__main__":
    main()
