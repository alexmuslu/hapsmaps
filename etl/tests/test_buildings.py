import json
import urllib.error

import pytest
from shapely.geometry import Polygon, shape
from shapely.ops import transform

from hapsmaps.buildings import (
    TO_METRES,
    assemble_rings,
    build_buildings,
    build_features,
    download,
    building_at,
    heights,
    heights_of,
    inset,
    overpass_query,
    parse_metres,
)

LAT = -36.848
LON = 174.765
DLAT = 1 / 110540


def dlon(lat=LAT):
    import math

    return 1 / (111320 * math.cos(math.radians(lat)))


def box(x, y, w, h):
    x0, y0 = LON + x * dlon(), LAT + y * DLAT
    x1, y1 = x0 + w * dlon(), y0 + h * DLAT
    return [{"lon": x0, "lat": y0}, {"lon": x1, "lat": y0}, {"lon": x1, "lat": y1}, {"lon": x0, "lat": y1}, {"lon": x0, "lat": y0}]


def way(id, geometry, **tags):
    return {"type": "way", "id": id, "tags": tags, "geometry": geometry}


def width_m(geometry):
    projected = transform(TO_METRES, shape(geometry))
    minx, _, maxx, _ = projected.bounds
    return maxx - minx


def test_overpass_query_asks_for_buildings_and_parts_in_the_bbox():
    query = overpass_query({"min_lon": 1, "min_lat": 2, "max_lon": 3, "max_lat": 4})
    assert '(2,1,4,3)' in query
    assert 'way["building:part"]' in query and "out geom" in query


@pytest.mark.parametrize(
    "value,expected",
    [("12", 12.0), ("12 m", 12.0), ("12.5m", 12.5), ("7,5", 7.5), ("40'", None), ("tall", None), (None, None)],
)
def test_parse_metres(value, expected):
    assert parse_metres(value) == expected


def test_heights_follow_openmaptiles_rules():
    assert heights({"height": "30"}) == (30.0, 0.0)
    assert heights({"building:levels": "10"}) == (36.6, 0.0)
    assert heights({}) == (5.0, 0.0)
    assert heights({"height": "20", "min_height": "8"}) == (20.0, 8.0)
    assert heights({"building:levels": "8", "building:min_level": "5"}) == (29.3, 18.3)
    assert heights({"height": "4", "min_height": "6"}) == (9.7, 6.0)


def test_assemble_rings_joins_split_ways_in_any_direction():
    a, b, c, d = (0, 0), (1, 0), (1, 1), (0, 1)
    rings = assemble_rings([[a, b], [c, b], [c, d, a]])
    assert len(rings) == 1
    assert rings[0][0] == rings[0][-1]
    assert len(rings[0]) == 5


def test_build_features_insets_walls_and_keeps_ids_and_heights():
    [feature] = build_features([way(1, box(0, 0, 40, 30), building="yes", height="45")], 1.5)
    assert feature["id"] == "w1"
    assert feature["properties"]["render_height"] == 45.0
    original = {"type": "Polygon", "coordinates": [[[q["lon"], q["lat"]] for q in box(0, 0, 40, 30)]]}
    assert width_m(original) - width_m(feature["geometry"]) == pytest.approx(3, abs=0.1)


def test_small_buildings_never_disappear():
    tiny = Polygon([(p["lon"], p["lat"]) for p in box(0, 0, 3, 3)])
    shrunk = inset(tiny, 1.5)
    assert not shrunk.is_empty
    assert transform(TO_METRES, shrunk).area > 0


def test_outlines_with_parts_are_hidden_and_parts_are_marked():
    elements = [
        way(1, box(0, 0, 40, 40), building="yes", height="10"),
        way(2, box(5, 5, 10, 10), **{"building:part": "yes", "height": "60", "min_height": "10"}),
        way(3, box(100, 0, 10, 10), building="no"),
    ]
    features = {f["id"]: f["properties"] for f in build_features(elements, 0)}
    assert features["w1"]["hide_3d"] is True
    assert features["w2"]["part"] is True
    assert features["w2"]["render_min_height"] == 10.0
    assert "w3" not in features


def test_relations_build_courtyards():
    outer = [[(p["lon"], p["lat"]) for p in box(0, 0, 40, 40)]]
    inner = [[(p["lon"], p["lat"]) for p in box(15, 15, 10, 10)]]
    relation = {
        "type": "relation",
        "id": 9,
        "tags": {"building": "yes", "type": "multipolygon"},
        "members": [
            {"type": "way", "role": "outer", "geometry": [{"lon": x, "lat": y} for x, y in outer[0]]},
            {"type": "way", "role": "inner", "geometry": [{"lon": x, "lat": y} for x, y in inner[0]]},
        ],
    }
    [feature] = build_features([relation], 0)
    assert feature["id"] == "r9"
    assert len(feature["geometry"]["coordinates"]) == 2


def test_building_at_finds_the_building_under_a_point():
    features = build_features([way(1, box(0, 0, 40, 40), building="yes", height="52"), way(2, box(60, 0, 10, 10), building="yes")], 0)
    found = building_at(features, LON + 20 * dlon(), LAT + 20 * DLAT)
    assert found["properties"]["render_height"] == 52.0
    assert building_at(features, LON - 0.01, LAT) is None


def test_build_buildings_writes_geojson_with_metadata(tmp_path):
    raw = tmp_path / "raw.json"
    raw.write_text(json.dumps({"osm3s": {"timestamp_osm_base": "2026-12-19T00:00:00Z"}, "elements": [way(1, box(0, 0, 20, 20), building="yes")]}))
    out = tmp_path / "out" / "auckland_cbd.geojson"
    metadata = build_buildings("auckland_cbd", raw, 1.5, out)
    data = json.loads(out.read_text())
    assert metadata["count"] == 1
    assert data["metadata"]["license"] == "ODbL 1.0"
    assert data["metadata"]["osm_timestamp"] == "2026-12-19T00:00:00Z"


def test_heights_of_reads_the_building_under_matching_pins():
    buildings = build_features([way(1, box(0, 0, 40, 40), building="yes", height="24")], 0)
    pins = [
        {"properties": {"name": "Clinique Counter Smith & Caughey's"}, "geometry": {"coordinates": [LON + 20 * dlon(), LAT + 20 * DLAT]}},
        {"properties": {"name": "Other"}, "geometry": {"coordinates": [LON, LAT]}},
    ]
    assert heights_of("clinique", pins, buildings) == [("Clinique Counter Smith & Caughey's", 24.0)]


class FakeResponse:
    def __init__(self, payload):
        self.payload = payload

    def __enter__(self):
        return self

    def __exit__(self, *args):
        return False

    def read(self):
        return self.payload


VALID = b'{"elements": [{"type": "way", "id": 1}]}'


def test_download_falls_back_to_next_endpoint():
    calls = []

    def opener(request, timeout):
        calls.append(request.full_url)
        if request.full_url == "https://a.example/api":
            raise urllib.error.URLError(OSError(101, "Network is unreachable"))
        return FakeResponse(VALID)

    assert download("q", urls=("https://a.example/api", "https://b.example/api"), opener=opener, sleep=lambda s: None) == VALID
    assert calls == ["https://a.example/api", "https://b.example/api"]


def test_download_retries_then_raises():
    calls = []
    waits = []

    def opener(request, timeout):
        calls.append(request.full_url)
        raise urllib.error.HTTPError(request.full_url, 429, "Too Many Requests", {}, None)

    with pytest.raises(RuntimeError, match="All Overpass endpoints failed"):
        download("q", urls=("https://a.example/api", "https://b.example/api"), waits=(5, 15), opener=opener, sleep=waits.append)
    assert len(calls) == 6
    assert waits == [5, 15]


@pytest.mark.parametrize(
    "payload",
    [b"<html>rate limited</html>", b'{"elements": []}', b'{"elements": [], "remark": "runtime error: timeout"}'],
)
def test_download_skips_invalid_responses(payload):
    responses = {"https://a.example/api": payload, "https://b.example/api": VALID}

    def opener(request, timeout):
        return FakeResponse(responses[request.full_url])

    assert download("q", urls=tuple(responses), opener=opener, sleep=lambda s: None) == VALID


def test_partly_covered_outlines_keep_their_uncovered_rest():
    elements = [
        way(1, box(0, 0, 60, 40), building="yes", **{"building:levels": "5"}),
        way(2, box(0, 0, 20, 40), **{"building:part": "yes", "height": "120"}),
    ]
    features = {f["id"]: f for f in build_features(elements, 1.5)}
    assert features["w1"]["properties"]["hide_3d"] is True
    rest = features["w1-rest"]
    assert rest["properties"]["render_height"] == 18.3
    assert rest["properties"]["rest_of"] == "w1"
    assert "hide_3d" not in rest["properties"]
    rest_area = transform(TO_METRES, shape(rest["geometry"])).area
    assert 1100 < rest_area < 1600
    part_area = transform(TO_METRES, shape(features["w2"]["geometry"])).area
    overlap = transform(TO_METRES, shape(rest["geometry"])).intersection(transform(TO_METRES, shape(features["w2"]["geometry"]))).area
    assert overlap < 0.01 * part_area


def test_fully_covered_outlines_have_no_rest():
    elements = [
        way(1, box(0, 0, 40, 40), building="yes", height="10"),
        way(2, box(0, 0, 40, 40), **{"building:part": "yes", "height": "60"}),
    ]
    ids = {f["id"] for f in build_features(elements, 1.5)}
    assert "w1-rest" not in ids


OVERPASS_PAGE = b"""<?xml version="1.0" encoding="UTF-8"?>
<html><body><p><strong style="color:#FF0000">Error</strong>: runtime error: open64: 0 Success /osm3s_osm_base Dispatcher_Client::request_read_and_idx::rate_limited. Please check /api/status for the quota of your IP address. </p></body></html>"""


def test_overpass_error_pages_are_summarised():
    from hapsmaps.buildings import check_payload, overpass_error

    assert overpass_error(OVERPASS_PAGE).startswith("runtime error: open64")
    assert "rate_limited" in overpass_error(OVERPASS_PAGE)
    with pytest.raises(ValueError, match="rate_limited"):
        check_payload(OVERPASS_PAGE)


def test_http_errors_show_the_overpass_reason():
    import io

    from hapsmaps.buildings import describe

    error = urllib.error.HTTPError("https://a.example/api", 504, "Gateway Timeout", {}, io.BytesIO(OVERPASS_PAGE))
    assert describe(error).startswith("HTTP 504 Gateway Timeout: runtime error")


def test_downloads_resolve_ipv4_only():
    import socket

    from hapsmaps.buildings import ipv4_only

    original = socket.getaddrinfo
    with ipv4_only():
        families = {info[0] for info in socket.getaddrinfo("localhost", 443)}
    assert families == {socket.AF_INET}
    assert socket.getaddrinfo is original
