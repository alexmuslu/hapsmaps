import json

import duckdb
import pytest

from hapsmaps.pins import build_pins, release_from_path, to_geojson


@pytest.fixture
def extract(tmp_path):
    path = tmp_path / "cbd_2026-11-18.0.parquet"
    duckdb.connect().sql(f"""
        COPY (
            SELECT * FROM (VALUES
                ('a', 'Cafe A', 'cafe', 'coffee_shop', ['food_and_drink', 'non_alcoholic_beverage_venue'], 0.95, NULL, '1 Queen Street', 'Auckland', ['https://a.nz'], []::VARCHAR[], ['+641'], NULL, 174.7651234567, -36.8481234567),
                ('b', 'Mystery B', NULL, NULL, NULL::VARCHAR[], 0.72, NULL, NULL, NULL, []::VARCHAR[], []::VARCHAR[], []::VARCHAR[], NULL, 174.766, -36.849),
                ('c', 'Office C', 'professional_service', 'accountant', ['services_and_business'], 0.41, NULL, '3 High Street', 'Auckland', []::VARCHAR[], []::VARCHAR[], []::VARCHAR[], NULL, 174.767, -36.850),
                ('d', 'Closed D', 'bar', 'pub', ['food_and_drink', 'alcoholic_beverage_venue'], 0.9, 'permanently_closed', NULL, NULL, []::VARCHAR[], []::VARCHAR[], []::VARCHAR[], NULL, 174.768, -36.851)
            ) AS t(id, name, basic_category, category, category_hierarchy, confidence, operating_status, address, locality, websites, socials, phones, brand, lon, lat)
        ) TO '{path}' (FORMAT parquet)
    """)
    return path


@pytest.fixture
def pins(extract, tmp_path):
    output = tmp_path / "pins" / "cbd.geojson"
    metadata = build_pins("cbd", extract, 0.7, output)
    return metadata, json.loads(output.read_text())


def test_filters_low_confidence_and_closed(pins):
    _, geojson = pins
    assert [f["id"] for f in geojson["features"]] == ["a", "b"]


def test_missing_category_becomes_other(pins):
    _, geojson = pins
    assert geojson["features"][1]["properties"]["category"] == "other"


def test_empty_values_are_dropped(pins):
    _, geojson = pins
    properties = geojson["features"][0]["properties"]
    assert "socials" not in properties
    assert "brand" not in properties
    assert properties["websites"] == ["https://a.nz"]


def test_coordinates_rounded_to_six_decimals(pins):
    _, geojson = pins
    assert geojson["features"][0]["geometry"]["coordinates"] == [174.765123, -36.848123]


def test_metadata(pins):
    metadata, geojson = pins
    assert metadata == {"region": "cbd", "release": "2026-11-18.0", "min_confidence": 0.7, "count": 2}
    assert geojson["metadata"] == metadata


def test_release_from_path():
    assert release_from_path("/x/auckland_cbd_2026-11-18.0.parquet", "auckland_cbd") == "2026-11-18.0"


def test_to_geojson_builds_point_features():
    result = to_geojson(
        rows=[("p1", "Cafe", None, 174.765, -36.848)],
        columns=["id", "name", "brand", "lon", "lat"],
        metadata={"count": 1},
    )
    feature = result["features"][0]
    assert result["type"] == "FeatureCollection"
    assert feature["geometry"] == {"type": "Point", "coordinates": [174.765, -36.848]}
    assert feature["properties"] == {"id": "p1", "name": "Cafe"}


def test_every_pin_gets_a_slug_and_city(pins):
    _, geojson = pins
    properties = [f["properties"] for f in geojson["features"]]
    assert [p["slug"] for p in properties] == ["cafe-a-cafe", "mystery-b-other"]
    assert properties[0]["city"] == "Auckland"
    assert "city" not in properties[1]


def test_every_pin_gets_a_group_without_the_raw_hierarchy(pins):
    _, geojson = pins
    properties = [f["properties"] for f in geojson["features"]]
    assert [p["group"] for p in properties] == ["cafes", "other"]
    assert all("hierarchy" not in p for p in properties)
