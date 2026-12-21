import pytest

from hapsmaps.db import MIGRATIONS_DIR, connect, migrate, migration_files


def write(directory, name, sql):
    path = directory / name
    path.write_text(sql)
    return path


def test_repository_migrations_are_numbered_in_order():
    files = migration_files(MIGRATIONS_DIR)
    assert files
    assert [version for version, _ in files] == sorted(version for version, _ in files)


def test_bad_migration_names_are_rejected(tmp_path):
    write(tmp_path, "1_start.sql", "SELECT 1;")
    with pytest.raises(ValueError, match="Bad migration file name"):
        migration_files(tmp_path)


def test_duplicate_migration_numbers_are_rejected(tmp_path):
    write(tmp_path, "0001_a.sql", "SELECT 1;")
    write(tmp_path, "0001_b.sql", "SELECT 1;")
    with pytest.raises(ValueError, match="Duplicate"):
        migration_files(tmp_path)


def test_migrations_apply_once_in_order(database_url, tmp_path):
    write(tmp_path, "0001_first.sql", "CREATE TABLE first (id int); CREATE TABLE second (id int);")
    write(tmp_path, "0002_second.sql", "INSERT INTO first VALUES (1);")
    with connect(database_url) as conn:
        assert migrate(conn, tmp_path) == ["0001_first.sql", "0002_second.sql"]
        assert migrate(conn, tmp_path) == []
        assert conn.execute("SELECT count(*) FROM first").fetchone()[0] == 1


def test_changed_applied_migration_stops_everything(database_url, tmp_path):
    path = write(tmp_path, "0001_first.sql", "CREATE TABLE first (id int);")
    with connect(database_url) as conn:
        migrate(conn, tmp_path)
        path.write_text("CREATE TABLE first (id bigint);")
        write(tmp_path, "0002_second.sql", "CREATE TABLE second (id int);")
        with pytest.raises(RuntimeError, match="changed on disk"):
            migrate(conn, tmp_path)
        assert conn.execute("SELECT to_regclass('second')").fetchone()[0] is None


def test_failed_migration_rolls_back(database_url, tmp_path):
    write(tmp_path, "0001_first.sql", "CREATE TABLE first (id int);")
    write(tmp_path, "0002_broken.sql", "CREATE TABLE second (id int); SELECT * FROM missing;")
    with connect(database_url) as conn:
        with pytest.raises(Exception):
            migrate(conn, tmp_path)
    with connect(database_url) as conn:
        assert conn.execute("SELECT to_regclass('first')").fetchone()[0] is None


def test_repository_schema_applies_with_postgis(database_url):
    with connect(database_url) as conn:
        applied = migrate(conn)
        assert applied[0] == "0001_places_and_buildings.sql"
        tables = {row[0] for row in conn.execute(
            "SELECT table_schema || '.' || table_name FROM information_schema.tables WHERE table_schema IN ('places', 'buildings')"
        )}
        assert {"places.places", "places.overture_records", "buildings.buildings", "buildings.osm_elements"} <= tables
        assert conn.execute("SELECT postgis_version()").fetchone()[0]
