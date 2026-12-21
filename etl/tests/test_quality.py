import pytest

from hapsmaps.quality import QualityError, check_buildings, check_count, check_places

REGION = {"min_lon": 174.75, "max_lon": 174.78, "min_lat": -36.87, "max_lat": -36.83}


def places(count, **overrides):
    rows = [{"id": f"p{i}", "name": f"Place {i}", "confidence": 0.9, "lon": 174.765, "lat": -36.848} for i in range(count)]
    for row in rows:
        row.update(overrides)
    return rows


def building(id, top=10.0, bottom=0.0, kind="Polygon"):
    return {"id": id, "properties": {"render_height": top, "render_min_height": bottom}, "geometry": {"type": kind, "coordinates": []}}


def test_good_places_pass():
    check_places(places(10), REGION, previous_count=10)


@pytest.mark.parametrize(
    "rows,message",
    [
        (places(10, lon=175.5), "failed checks"),
        (places(10, confidence=1.5), "failed checks"),
        (places(10, name=None), "failed checks"),
        (places(10) + places(1), "failed checks"),
    ],
)
def test_bad_places_are_stopped(rows, message):
    with pytest.raises(QualityError, match=message):
        check_places(rows, REGION, previous_count=None)


def test_big_drops_and_empty_data_are_stopped():
    with pytest.raises(QualityError, match="below the current"):
        check_count("places", 60, 100)
    with pytest.raises(QualityError, match="empty"):
        check_count("places", 0, None)
    check_count("places", 75, 100)
    check_count("places", 5, None)


def test_good_buildings_pass():
    check_buildings([building("w1"), building("w2", 30, 10, "MultiPolygon")], previous_count=2)


@pytest.mark.parametrize(
    "features",
    [
        [building("w1", top=-1)],
        [building("w1", top=5, bottom=8)],
        [building("w1", kind="Point")],
        [building("w1"), building("w1")],
    ],
)
def test_bad_buildings_are_stopped(features):
    with pytest.raises(QualityError):
        check_buildings(features, previous_count=None)
