import os
import uuid
from pathlib import Path

import psycopg
import pytest

from hapsapi import database

MIGRATIONS_DIR = Path(__file__).resolve().parents[2] / "db" / "migrations"


@pytest.fixture(autouse=True)
def fresh_pool(monkeypatch):
    monkeypatch.delenv("HAPSMAPS_DATABASE_URL", raising=False)
    monkeypatch.delenv("HAPSMAPS_DATABASE_AUTH", raising=False)
    database.pool.cache_clear()
    yield
    if database.pool.cache_info().currsize:
        database.pool().close()
    database.pool.cache_clear()


@pytest.fixture
def empty_database(monkeypatch):
    admin_url = os.environ.get("HAPSMAPS_TEST_DATABASE_URL")
    if not admin_url:
        pytest.skip("HAPSMAPS_TEST_DATABASE_URL is not set")
    name = f"hapsmaps_api_{uuid.uuid4().hex[:12]}"
    with psycopg.connect(admin_url, autocommit=True) as admin:
        admin.execute(f'CREATE DATABASE "{name}"')
    url = psycopg.conninfo.make_conninfo(admin_url, dbname=name)
    with psycopg.connect(url) as conn:
        for path in sorted(MIGRATIONS_DIR.glob("*.sql")):
            conn.execute(path.read_text())
    monkeypatch.setenv("HAPSMAPS_DATABASE_URL", url)
    yield url
    with psycopg.connect(admin_url, autocommit=True) as admin:
        admin.execute(f'DROP DATABASE "{name}" WITH (FORCE)')


@pytest.fixture
def published(empty_database):
    with psycopg.connect(empty_database) as conn:
        conn.execute("INSERT INTO places.publications (region, release, place_count) VALUES ('auckland_cbd', '2026-12-16.0', 5)")
        for number in range(1, 6):
            conn.execute(
                "INSERT INTO places.published (region, id, slug, name, category, category_group, phones, geom) "
                "VALUES ('auckland_cbd', %s, %s, %s, 'cafe', 'cafes', %s, ST_SetSRID(ST_MakePoint(174.765, -36.848), 4326))",
                (f"place-{number}", f"cafe-{number}", f"Café {number}", '["+6491234567"]'),
            )
    return empty_database
