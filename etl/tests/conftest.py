import os
import uuid

import pytest

psycopg = pytest.importorskip("psycopg")


@pytest.fixture
def database_url():
    admin_url = os.environ.get("HAPSMAPS_TEST_DATABASE_URL")
    if not admin_url:
        pytest.skip("HAPSMAPS_TEST_DATABASE_URL is not set")
    name = f"hapsmaps_test_{uuid.uuid4().hex[:12]}"
    with psycopg.connect(admin_url, autocommit=True) as admin:
        admin.execute(f'CREATE DATABASE "{name}"')
    url = psycopg.conninfo.make_conninfo(admin_url, dbname=name)
    yield url
    with psycopg.connect(admin_url, autocommit=True) as admin:
        admin.execute(f'DROP DATABASE "{name}" WITH (FORCE)')
