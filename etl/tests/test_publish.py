import json

import pytest

from hapsmaps.db import connect, migrate
from hapsmaps.publish import publish_places
from hapsmaps.quality import QualityError

REGION = "auckland_cbd"


def pin(id, slug, **properties):
    return {
        "type": "Feature",
        "id": id,
        "geometry": {"type": "Point", "coordinates": [174.765, -36.848]},
        "properties": {"id": id, "slug": slug, "category": "cafe", "group": "cafes", **properties},
    }


def pins_file(tmp_path, features, release="2026-12-16.0"):
    path = tmp_path / "pins.geojson"
    path.write_text(json.dumps({"type": "FeatureCollection", "metadata": {"release": release}, "features": features}))
    return path


def test_published_places_keep_every_detail(database_url, tmp_path):
    feature = pin(
        "a", "cafe-a", name="Café A", detailed_category="coffee_shop", location="Queen Street",
        address="1 Queen Street", city="Auckland", websites=["https://a.nz"], phones=["+641"],
    )
    with connect(database_url) as conn:
        migrate(conn)
        assert publish_places(conn, REGION, pins_file(tmp_path, [feature])) == {"release": "2026-12-16.0", "count": 1}
        row = conn.execute(
            "SELECT id, slug, name, category, detailed_category, category_group, location, address, city, brand, "
            "websites, socials, phones, ST_X(geom), ST_Y(geom) FROM places.published"
        ).fetchone()
    assert row == (
        "a", "cafe-a", "Café A", "cafe", "coffee_shop", "cafes", "Queen Street", "1 Queen Street", "Auckland", None,
        ["https://a.nz"], [], ["+641"], 174.765, -36.848,
    )


def test_publishing_again_replaces_places_and_allows_slug_swaps(database_url, tmp_path):
    first = [pin("a", "one"), pin("b", "two"), pin("c", "three"), pin("d", "four")]
    second = [pin("a", "two"), pin("b", "one"), pin("c", "three")]
    with connect(database_url) as conn:
        migrate(conn)
        publish_places(conn, REGION, pins_file(tmp_path, first))
        publish_places(conn, REGION, pins_file(tmp_path, second, "2027-01-20.0"))
        rows = conn.execute("SELECT id, slug FROM places.published ORDER BY id").fetchall()
        publication = conn.execute("SELECT release, place_count FROM places.publications").fetchall()
    assert rows == [("a", "two"), ("b", "one"), ("c", "three")]
    assert publication == [("2027-01-20.0", 3)]


@pytest.mark.parametrize("remaining", [0, 1])
def test_empty_or_shrunken_data_keeps_the_previous_publication(database_url, tmp_path, remaining):
    features = [pin("a", "one"), pin("b", "two"), pin("c", "three")]
    with connect(database_url) as conn:
        migrate(conn)
        publish_places(conn, REGION, pins_file(tmp_path, features))
        with pytest.raises(QualityError):
            publish_places(conn, REGION, pins_file(tmp_path, features[:remaining]))
        assert conn.execute("SELECT count(*) FROM places.published").fetchone()[0] == 3
