import argparse
import json
from pathlib import Path

import duckdb

from hapsmaps.groups import group_of
from hapsmaps.overture import ROOT, load_region
from hapsmaps.review import find_parquet
from hapsmaps.slugs import assign_slugs, locations

PINS_DIR = ROOT / "data" / "pins"
FALLBACK_CATEGORY = "other"


def freshness_filter(release, max_age_months, excluded_only_sources):
    clauses = []
    if excluded_only_sources:
        excluded = ", ".join(f"'{name}'" for name in excluded_only_sources)
        clauses.append(f"NOT (len(source_datasets) > 0 AND list_has_all([{excluded}], source_datasets))")
    if max_age_months:
        reference = release[:10]
        clauses.append(
            f"(source_updated IS NULL OR TRY_CAST(substr(source_updated, 1, 10) AS DATE) >= DATE '{reference}' - INTERVAL {int(max_age_months)} MONTH)"
        )
    return "".join(f"\n          AND {clause}" for clause in clauses)


def pins_query(path, min_confidence, freshness=""):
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
            source_datasets,
            round(lon::DOUBLE, 6) AS lon,
            round(lat::DOUBLE, 6) AS lat
        FROM read_parquet('{path}')
        WHERE confidence >= {min_confidence}
          AND coalesce(operating_status, 'open') <> 'permanently_closed'{freshness}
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
    streets = locations(places)
    for place in places:
        place["slug"] = slugs[place["id"]]
        if place["id"] in streets:
            place["location"] = streets[place["id"]]


def release_from_path(path, region_key):
    return Path(path).stem.removeprefix(f"{region_key}_")


def count_sources(features):
    counts = {}
    for feature in features:
        for dataset in feature["properties"].pop("source_datasets", []):
            counts[dataset] = counts.get(dataset, 0) + 1
    return dict(sorted(counts.items()))


def build_pins(region_key, parquet_path, min_confidence, output_path, max_age_months=None, excluded_only_sources=()):
    con = duckdb.connect()
    release = release_from_path(parquet_path, region_key)
    freshness = freshness_filter(release, max_age_months, list(excluded_only_sources))
    relation = con.sql(pins_query(parquet_path, min_confidence, freshness))
    rows = relation.fetchall()
    metadata = {
        "region": region_key,
        "release": release,
        "min_confidence": min_confidence,
        "max_source_age_months": max_age_months,
        "excluded_only_sources": list(excluded_only_sources),
        "count": len(rows),
    }
    output_path.parent.mkdir(parents=True, exist_ok=True)
    geojson = to_geojson(rows, relation.columns, metadata)
    metadata["sources"] = count_sources(geojson["features"])
    add_groups(geojson["features"])
    add_slugs(geojson["features"])
    output_path.write_text(json.dumps(geojson, ensure_ascii=False, separators=(",", ":")))
    return metadata


def main():
    parser = argparse.ArgumentParser(description="Build the map pin GeoJSON from the latest Overture extract.")
    parser.add_argument("--region", default="auckland_cbd")
    parser.add_argument("--parquet", type=Path, help="places parquet to read instead of the latest Overture extract")
    args = parser.parse_args()

    region = load_region(args.region)
    parquet_path = args.parquet or find_parquet(args.region)
    output_path = PINS_DIR / f"{args.region}.geojson"
    metadata = build_pins(
        args.region,
        parquet_path,
        region["min_confidence"],
        output_path,
        region.get("max_source_age_months"),
        region.get("excluded_only_sources", []),
    )

    print(f"Release: {metadata['release']} | min_confidence: {metadata['min_confidence']}")
    print(f"Pins: {metadata['count']} | sources: {metadata['sources']}")
    print(f"GeoJSON: {output_path} ({output_path.stat().st_size / 1024:.0f} KiB)")


if __name__ == "__main__":
    main()
