import argparse
import json
from pathlib import Path

from hapsmaps.db import connect
from hapsmaps.pins import PINS_DIR
from hapsmaps.quality import check_count

INSERT_SQL = """
    INSERT INTO places.published (
        region, id, slug, name, category, detailed_category, category_group, location,
        address, city, brand, websites, socials, phones, geom
    ) VALUES (
        %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, ST_SetSRID(ST_MakePoint(%s, %s), 4326)
    )
"""


def published_row(region, feature):
    properties = feature["properties"]
    lon, lat = feature["geometry"]["coordinates"]
    return (
        region,
        properties["id"],
        properties["slug"],
        properties.get("name"),
        properties["category"],
        properties.get("detailed_category"),
        properties["group"],
        properties.get("location"),
        properties.get("address"),
        properties.get("city"),
        properties.get("brand"),
        *[json.dumps(properties.get(key) or [], ensure_ascii=False) for key in ("websites", "socials", "phones")],
        lon,
        lat,
    )


def publish_places(conn, region, pins_path):
    geojson = json.loads(Path(pins_path).read_text())
    release = geojson["metadata"]["release"]
    rows = [published_row(region, feature) for feature in geojson["features"]]
    with conn.transaction():
        previous = conn.execute("SELECT place_count FROM places.publications WHERE region = %s FOR UPDATE", (region,)).fetchone()
        check_count("published places", len(rows), previous[0] if previous else 0)
        conn.execute(
            "INSERT INTO places.publications (region, release, place_count) VALUES (%s, %s, %s) "
            "ON CONFLICT (region) DO UPDATE SET release = excluded.release, place_count = excluded.place_count, published_at = now()",
            (region, release, len(rows)),
        )
        conn.execute("DELETE FROM places.published WHERE region = %s", (region,))
        with conn.cursor() as cur:
            cur.executemany(INSERT_SQL, rows)
    return {"release": release, "count": len(rows)}


def main():
    parser = argparse.ArgumentParser(description="Publish the places shown on the map to the table the API reads.")
    parser.add_argument("--region", default="auckland_cbd")
    args = parser.parse_args()
    with connect() as conn:
        result = publish_places(conn, args.region, PINS_DIR / f"{args.region}.geojson")
    print(f"Published places: {result['count']} | release {result['release']}")


if __name__ == "__main__":
    main()
