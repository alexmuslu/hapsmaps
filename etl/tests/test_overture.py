import duckdb
import pytest

from hapsmaps.overture import build_query, choose_release, full_query, latest_release, load_region

REGION_TOML = """
[test_region]
name = "Test"
min_lon = 174.75
min_lat = -36.86
max_lon = 174.78
max_lat = -36.84

[broken_region]
name = "Broken"
min_lon = 174.78
min_lat = -36.86
max_lon = 174.75
max_lat = -36.84
"""


@pytest.fixture
def config_path(tmp_path):
    path = tmp_path / "regions.toml"
    path.write_text(REGION_TOML)
    return path


def test_load_region_returns_bbox(config_path):
    region = load_region("test_region", config_path)
    assert region["min_lon"] == 174.75
    assert region["max_lat"] == -36.84


def test_load_region_unknown_key(config_path):
    with pytest.raises(KeyError, match="test_region"):
        load_region("nowhere", config_path)


def test_load_region_invalid_bbox(config_path):
    with pytest.raises(ValueError):
        load_region("broken_region", config_path)


def test_build_query_uses_path_and_bbox(config_path):
    query = build_query("az://release/x/*", load_region("test_region", config_path))
    assert "read_parquet('az://release/x/*'" in query
    assert "bbox.xmin >= 174.75" in query
    assert "bbox.ymax <= -36.84" in query


def test_full_query_keeps_every_column_inside_the_bbox(config_path):
    query = full_query("az://release/x/*", load_region("test_region", config_path))
    assert query.startswith("SELECT * FROM read_parquet('az://release/x/*'")
    assert "bbox.xmin >= 174.75" in query


def test_query_filters_by_bbox_on_overture_shaped_parquet(tmp_path, config_path):
    con = duckdb.connect()
    try:
        con.sql("INSTALL spatial; LOAD spatial;")
    except duckdb.Error:
        pytest.skip("DuckDB spatial extension not available")
    path = tmp_path / "places.parquet"
    rows = [("inside", 174.765, -36.848), ("outside", 174.700, -36.900)]
    selects = [
        f"""SELECT '{pid}' AS id,
            {{'primary': 'Place {pid}'}} AS names,
            'cafe' AS basic_category,
            {{'primary': 'coffee_shop', 'hierarchy': ['food_and_drink', 'coffee_shop']}} AS taxonomy,
            0.9 AS confidence,
            'open' AS operating_status,
            ['https://example.nz'] AS websites,
            []::VARCHAR[] AS socials,
            ['+6491234567'] AS phones,
            [{{'freeform': '1 Queen Street', 'locality': 'Auckland', 'postcode': '1010'}}] AS addresses,
            {{'names': {{'primary': NULL::VARCHAR}}}} AS brand,
            ST_Point({lon}, {lat}) AS geometry,
            {{'xmin': {lon}, 'xmax': {lon}, 'ymin': {lat}, 'ymax': {lat}}} AS bbox,
            [{{'dataset': 'meta', 'record_id': '{pid}', 'update_time': '2026-11-01T00:00:00Z'}}, {{'dataset': 'Overture', 'record_id': '{pid}', 'update_time': '2026-12-11T00:00:00Z'}}] AS sources"""
        for pid, lon, lat in rows
    ]
    con.sql(f"COPY ({' UNION ALL '.join(selects)}) TO '{path}' (FORMAT parquet)")

    region = load_region("test_region", config_path)
    full_path = tmp_path / "full.parquet"
    con.sql(f"COPY ({full_query(str(path), region)}) TO '{full_path}' (FORMAT parquet)")
    full = con.sql(f"SELECT * FROM read_parquet('{full_path}')")
    assert {"sources", "names", "addresses", "bbox"} <= set(full.columns)
    assert [row[0] for row in con.sql(f"SELECT id FROM read_parquet('{full_path}')").fetchall()] == ["inside"]

    result = con.sql(build_query(str(full_path), region))
    records = [dict(zip(result.columns, row)) for row in result.fetchall()]

    assert [r["id"] for r in records] == ["inside"]
    assert records[0]["name"] == "Place inside"
    assert records[0]["category"] == "coffee_shop"
    assert records[0]["address"] == "1 Queen Street"
    assert records[0]["lon"] == pytest.approx(174.765)
    assert records[0]["source_datasets"] == ["meta"]
    assert records[0]["source_updated"].startswith("2026-11-01")


def test_latest_release_reads_catalog(tmp_path):
    catalog = tmp_path / "catalog.json"
    catalog.write_text('{"type": "Catalog", "latest": "2026-12-17.0"}')
    assert latest_release(duckdb.connect(), str(catalog)) == "2026-12-17.0"


def never_called():
    raise AssertionError("latest release must not be fetched")


def test_choose_release_prefers_cli_value():
    assert choose_release("2026-10-21.0", {"release": "2026-12-16.0"}, never_called) == "2026-10-21.0"


def test_choose_release_uses_pinned_region_release():
    assert choose_release(None, {"release": "2026-12-16.0"}, never_called) == "2026-12-16.0"


def test_choose_release_falls_back_to_latest():
    assert choose_release(None, {}, lambda: "2026-12-16.0") == "2026-12-16.0"
