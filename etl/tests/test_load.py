import json

import duckdb
import shapely
from shapely.geometry import Point

from hapsmaps.db import connect, migrate
from hapsmaps.load import has_snapshot_since, load_buildings, load_overture, plain, row_hash, snapshot_date

REGION = "test_region"


def write_full(path, places):
    con = duckdb.connect()
    con.execute('CREATE TABLE full_places (id VARCHAR, names STRUCT("primary" VARCHAR), confidence DOUBLE, geometry BLOB)')
    for place in places:
        wkb = shapely.to_wkb(Point(place["lon"], place["lat"]))
        con.execute("INSERT INTO full_places VALUES (?, {'primary': ?}, ?, ?)", [place["id"], place["name"], place["confidence"], wkb])
    con.execute(f"COPY full_places TO '{path}' (FORMAT parquet)")


def write_places(path, places):
    con = duckdb.connect()
    con.execute(
        "CREATE TABLE slim (id VARCHAR, name VARCHAR, basic_category VARCHAR, category VARCHAR, confidence DOUBLE, "
        "operating_status VARCHAR, address VARCHAR, locality VARCHAR, postcode VARCHAR, brand VARCHAR, websites VARCHAR[], "
        "socials VARCHAR[], phones VARCHAR[], source_datasets VARCHAR[], source_updated VARCHAR, lon DOUBLE, lat DOUBLE)"
    )
    for p in places:
        con.execute(
            "INSERT INTO slim VALUES (?, ?, 'cafe', 'cafe', ?, NULL, '1 Queen St', 'Auckland', '1010', NULL, ?, NULL, NULL, ['meta'], '2026-11-01', ?, ?)",
            [p["id"], p["name"], p["confidence"], p.get("websites"), p["lon"], p["lat"]],
        )
    con.execute(f"COPY slim TO '{path}' (FORMAT parquet)")


def release_files(tmp_path, release, places):
    full = tmp_path / f"full_{release}.parquet"
    slim = tmp_path / f"slim_{release}.parquet"
    write_full(full, places)
    write_places(slim, places)
    return full, slim


def place(id, name, lon=174.765, lat=-36.848, **extra):
    return {"id": id, "name": name, "confidence": 0.9, "lon": lon, "lat": lat, **extra}


def current_places(conn):
    return {row[0]: row[1] for row in conn.execute("SELECT id, name FROM places.places WHERE region = %s AND valid_to IS NULL", (REGION,))}


def test_plain_turns_wkb_and_dates_into_json():
    import datetime

    value = plain({"geometry": shapely.to_wkb(Point(1, 2)), "when": datetime.date(2026, 12, 1)})
    assert value["geometry"] == {"type": "Point", "coordinates": (1.0, 2.0)}
    assert value["when"] == "2026-12-01"


def test_row_hash_ignores_key_order():
    assert row_hash({"a": 1, "b": 2}) == row_hash({"b": 2, "a": 1})
    assert row_hash({"a": 1}) != row_hash({"a": 2})


def test_snapshot_date_comes_from_the_raw_file_name():
    assert str(snapshot_date("data/osm/auckland_cbd_buildings_2026-12-19.json")) == "2026-12-19"


def test_overture_releases_build_scd2_history(database_url, tmp_path):
    first = [place("a", "Cafe A"), place("b", "Bar B"), place("c", "Shop C", websites=["https://c.nz"])]
    second = [place("a", "Cafe A"), place("b", "Bar B Renamed"), place("d", "New D")]
    with connect(database_url) as conn:
        migrate(conn)
        result = load_overture(conn, REGION, "2026-11-01.0", *release_files(tmp_path, "1", first))
        assert result == {"records": 3, "added": 3, "changed": 0, "removed": 0, "unchanged": 0}
        assert load_overture(conn, REGION, "2026-11-01.0", *release_files(tmp_path, "1b", first)) is None
        result = load_overture(conn, REGION, "2026-12-01.0", *release_files(tmp_path, "2", second))
        assert result == {"records": 3, "added": 1, "changed": 1, "removed": 1, "unchanged": 1}
        assert current_places(conn) == {"a": "Cafe A", "b": "Bar B Renamed", "d": "New D"}
        history = conn.execute(
            "SELECT name, valid_from, valid_to FROM places.places WHERE id = 'b' ORDER BY valid_from"
        ).fetchall()
        assert history == [("Bar B", "2026-11-01.0", "2026-12-01.0"), ("Bar B Renamed", "2026-12-01.0", None)]
        assert conn.execute("SELECT valid_to FROM places.places WHERE id = 'c'").fetchone()[0] == "2026-12-01.0"
        archived = conn.execute("SELECT count(*) FROM places.overture_records WHERE region = %s", (REGION,)).fetchone()[0]
        assert archived == 6
        record = conn.execute("SELECT record FROM places.overture_records WHERE id = 'c' AND release = '2026-11-01.0'").fetchone()[0]
        assert record["names"]["primary"] == "Shop C"
        assert record["geometry"]["type"] == "Point"
        websites = conn.execute("SELECT websites FROM places.places WHERE id = 'c'").fetchone()[0]
        assert websites == ["https://c.nz"]
        lon = conn.execute("SELECT ST_X(geom) FROM places.places WHERE id = 'a'").fetchone()[0]
        assert lon == 174.765


def feature(id, height, offset=0.0):
    ring = [[174.76 + offset, -36.85], [174.7601 + offset, -36.85], [174.7601 + offset, -36.8499], [174.76 + offset, -36.85]]
    return {"type": "Feature", "id": id, "properties": {"id": id, "render_height": height, "render_min_height": 0}, "geometry": {"type": "Polygon", "coordinates": [ring]}}


def osm_files(tmp_path, day, features):
    raw = tmp_path / f"{REGION}_buildings_{day}.json"
    raw.write_text(json.dumps({"osm3s": {"timestamp_osm_base": f"{day}T00:00:00Z"}, "elements": [{"type": "way", "id": int(f["id"][1:])} for f in features]}))
    geojson = tmp_path / f"buildings_{day}.geojson"
    geojson.write_text(json.dumps({"type": "FeatureCollection", "features": features}))
    return raw, geojson


def test_buildings_snapshots_build_scd2_history(database_url, tmp_path):
    with connect(database_url) as conn:
        migrate(conn)
        result = load_buildings(conn, REGION, *osm_files(tmp_path, "2026-12-01", [feature("w1", 10), feature("w2", 20, 0.001)]))
        assert result == {"elements": 2, "added": 2, "changed": 0, "removed": 0, "unchanged": 0}
        assert load_buildings(conn, REGION, *osm_files(tmp_path, "2026-12-01", [feature("w1", 10)])) is None
        result = load_buildings(conn, REGION, *osm_files(tmp_path, "2027-01-01", [feature("w1", 12), feature("w3", 5, 0.002)]))
        assert result == {"elements": 2, "added": 1, "changed": 1, "removed": 1, "unchanged": 0}
        rows = conn.execute(
            "SELECT id, properties->>'render_height', GeometryType(geom) FROM buildings.buildings WHERE valid_to IS NULL ORDER BY id"
        ).fetchall()
        assert rows == [("w1", "12", "MULTIPOLYGON"), ("w3", "5", "MULTIPOLYGON")]
        assert conn.execute("SELECT count(*) FROM buildings.osm_elements").fetchone()[0] == 4


def test_snapshot_check_looks_at_the_given_month(database_url, tmp_path):
    import datetime

    with connect(database_url) as conn:
        migrate(conn)
        assert has_snapshot_since(conn, REGION, datetime.date(2026, 12, 1)) is False
        load_buildings(conn, REGION, *osm_files(tmp_path, "2026-12-19", [feature("w1", 10)]))
        assert has_snapshot_since(conn, REGION, datetime.date(2026, 12, 1)) is True
        assert has_snapshot_since(conn, REGION, datetime.date(2027, 1, 1)) is False


def test_failed_quality_check_leaves_the_database_untouched(database_url, tmp_path):
    import pytest

    from hapsmaps.quality import QualityError

    bounds = {"min_lon": 174.75, "max_lon": 174.78, "min_lat": -36.87, "max_lat": -36.83}
    with connect(database_url) as conn:
        migrate(conn)
        load_overture(conn, REGION, "2026-11-01.0", *release_files(tmp_path, "1", [place(f"p{i}", f"P{i}") for i in range(10)]), bounds)
        with pytest.raises(QualityError, match="below the current"):
            load_overture(conn, REGION, "2026-12-01.0", *release_files(tmp_path, "2", [place("p0", "P0")]), bounds)
        assert conn.execute("SELECT count(*) FROM places.overture_releases").fetchone()[0] == 1
        assert len(current_places(conn)) == 10
