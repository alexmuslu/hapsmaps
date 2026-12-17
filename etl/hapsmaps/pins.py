import argparse
import json
from pathlib import Path

import duckdb

from hapsmaps.groups import group_of
from hapsmaps.overture import ROOT, load_region
from hapsmaps.review import find_parquet
from hapsmaps.slugs import assign_slugs

PINS_DIR = ROOT / "data" / "pins"
FALLBACK_CATEGORY = "other"


def pins_query(path, min_confidence):
    return f"""
        SELECT
            id,
            name,
            coalesce(basic_category, '{FALLBACK_CATEGORY}') AS category,
            category AS detailed_category,
            category_hierarchy AS hierarchy,
            address,
            locality AS city,
            websites,
            socials,
            phones,
            brand,
            round(lon::DOUBLE, 6) AS lon,
            round(lat::DOUBLE, 6) AS lat
        FROM read_parquet('{path}')
        WHERE confidence >= {min_confidence}
          AND coalesce(operating_status, 'open') <> 'permanently_closed'
        ORDER BY id
    """


def is_empty(value):
    return value is None or value == "" or value == []


def to_geojson(rows, columns, metadata):
    features = []
    for row in rows:
        properties = {k: v for k, v in zip(columns, row) if not is_empty(v)}
        lon = properties.pop("lon")
        lat = properties.pop("lat")
        features.append({
            "type": "Feature",
            "id": properties["id"],
            "geometry": {"type": "Point", "coordinates": [lon, lat]},
            "properties": properties,
        })
    return {"type": "FeatureCollection", "metadata": metadata, "features": features}


def add_groups(features):
    for feature in features:
        properties = feature["properties"]
        properties["group"] = group_of(properties.pop("hierarchy", None))


def add_slugs(features):
    places = [feature["properties"] for feature in features]
    slugs = assign_slugs(places, categories={place["category"] for place in places})
    for place in places:
        place["slug"] = slugs[place["id"]]


def release_from_path(path, region_key):
    return Path(path).stem.removeprefix(f"{region_key}_")


def build_pins(region_key, parquet_path, min_confidence, output_path):
    con = duckdb.connect()
    relation = con.sql(pins_query(parquet_path, min_confidence))
    rows = relation.fetchall()
    metadata = {
        "region": region_key,
        "release": release_from_path(parquet_path, region_key),
        "min_confidence": min_confidence,
        "count": len(rows),
    }
    output_path.parent.mkdir(parents=True, exist_ok=True)
    geojson = to_geojson(rows, relation.columns, metadata)
    add_groups(geojson["features"])
    add_slugs(geojson["features"])
    output_path.write_text(json.dumps(geojson, ensure_ascii=False, separators=(",", ":")))
    return metadata


def main():
    parser = argparse.ArgumentParser(description="Build the map pin GeoJSON from the latest Overture extract.")
    parser.add_argument("--region", default="auckland_cbd")
    args = parser.parse_args()

    region = load_region(args.region)
    parquet_path = find_parquet(args.region)
    output_path = PINS_DIR / f"{args.region}.geojson"
    metadata = build_pins(args.region, parquet_path, region["min_confidence"], output_path)

    print(f"Release: {metadata['release']} | min_confidence: {metadata['min_confidence']}")
    print(f"Pins: {metadata['count']}")
    print(f"GeoJSON: {output_path} ({output_path.stat().st_size / 1024:.0f} KiB)")


if __name__ == "__main__":
    main()
