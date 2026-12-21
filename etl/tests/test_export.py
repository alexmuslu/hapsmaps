import json

import duckdb

from hapsmaps.db import connect, migrate
from hapsmaps.export import export_buildings, export_places
from hapsmaps.load import load_buildings, load_overture
from hapsmaps.pins import build_pins
from test_load import REGION, feature, osm_files, place, release_files


def test_exported_places_feed_the_pin_builder(database_url, tmp_path):
    first = [place("a", "Cafe A", websites=["https://a.nz"]), place("b", "Bar B"), place("c", "Shop C")]
    second = [place("a", "Cafe A", websites=["https://a.nz"]), place("b", "Bar B Renamed")]
    with connect(database_url) as conn:
        migrate(conn)
        load_overture(conn, REGION, "2026-11-01.0", *release_files(tmp_path, "1", first))
        load_overture(conn, REGION, "2026-12-01.0", *release_files(tmp_path, "2", second))
        path, count = export_places(conn, REGION, tmp_path / "db")
    assert path.name == f"{REGION}_2026-12-01.0.parquet"
    assert count == 2
    rows = duckdb.sql(f"SELECT id, name, websites, socials, lon FROM read_parquet('{path}') ORDER BY id").fetchall()
    assert rows == [("a", "Cafe A", ["https://a.nz"], None, 174.765), ("b", "Bar B Renamed", None, None, 174.765)]
    output = tmp_path / "pins.geojson"
    metadata = build_pins(REGION, path, 0.7, output)
    assert metadata["release"] == "2026-12-01.0"
    assert metadata["count"] == 2
    names = sorted(f["properties"]["name"] for f in json.loads(output.read_text())["features"])
    assert names == ["Bar B Renamed", "Cafe A"]


def test_exported_buildings_keep_ids_properties_and_shapes(database_url, tmp_path):
    with connect(database_url) as conn:
        migrate(conn)
        load_buildings(conn, REGION, *osm_files(tmp_path, "2026-12-01", [feature("w1", 10), feature("w2", 20, 0.001)]))
        load_buildings(conn, REGION, *osm_files(tmp_path, "2027-01-01", [feature("w1", 12), feature("w3", 5, 0.002)]))
        output = tmp_path / "buildings.geojson"
        metadata = export_buildings(conn, REGION, output)
    assert metadata["snapshot"] == "2027-01-01"
    assert metadata["count"] == 2
    exported = json.loads(output.read_text())["features"][0]
    assert exported["id"] == "w1"
    assert exported["properties"]["render_height"] == 12
    assert exported["geometry"]["type"] == "MultiPolygon"
    assert exported["geometry"]["coordinates"][0][0][0] == [174.76, -36.85]
