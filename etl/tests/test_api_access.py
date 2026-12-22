import uuid

import psycopg
import pytest
from psycopg import sql

from hapsmaps.api_access import create_login, grant_read_access
from hapsmaps.db import connect, migrate

FAKE_ENTRA_FUNCTION = """
    CREATE FUNCTION pgaadauth_create_principal_with_oid(name text, oid text, type text, admin boolean, mfa boolean)
    RETURNS text LANGUAGE plpgsql AS $$
    BEGIN
        EXECUTE format('CREATE ROLE %I LOGIN', name);
        RETURN 'Created role for ' || name;
    END $$
"""


@pytest.fixture
def api_login(database_url):
    name = f"id-hapsmaps-api-{uuid.uuid4().hex[:8]}"
    with connect(database_url) as conn:
        migrate(conn)
        conn.execute(FAKE_ENTRA_FUNCTION)
        assert create_login(conn, name, "00000000-0000-0000-0000-000000000000") is True
        assert create_login(conn, name, "00000000-0000-0000-0000-000000000000") is False
        grant_read_access(conn, name)
        grant_read_access(conn, name)
    yield database_url, name
    with connect(database_url) as conn:
        conn.execute(sql.SQL("DROP OWNED BY {}").format(sql.Identifier(name)))
        conn.execute(sql.SQL("DROP ROLE {}").format(sql.Identifier(name)))


@pytest.mark.parametrize(
    "query",
    [
        "SELECT ST_X(geom), ST_Y(geom) FROM places.published",
        "SELECT release FROM places.publications",
    ],
)
def test_api_login_reads_published_places(api_login, query):
    url, name = api_login
    with connect(url) as conn:
        conn.execute(sql.SQL("SET ROLE {}").format(sql.Identifier(name)))
        assert conn.execute(query).fetchall() == []


@pytest.mark.parametrize(
    "query",
    [
        "SELECT * FROM places.places",
        "SELECT * FROM places.overture_records",
        "SELECT * FROM buildings.buildings",
        "SELECT * FROM public.schema_migrations",
        "DELETE FROM places.published",
        "CREATE TABLE places.other (id int)",
    ],
)
def test_api_login_can_do_nothing_else(api_login, query):
    url, name = api_login
    with connect(url) as conn:
        conn.execute(sql.SQL("SET ROLE {}").format(sql.Identifier(name)))
        with pytest.raises(psycopg.errors.InsufficientPrivilege):
            conn.execute(query)
