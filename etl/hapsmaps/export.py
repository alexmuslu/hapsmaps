import argparse
import json
from pathlib import Path

import duckdb

from hapsmaps.buildings import OUTPUT_DIR as BUILDINGS_DIR
from hapsmaps.db import connect
from hapsmaps.overture import ROOT

EXPORT_DIR = ROOT / "data" / "db"
PLACES_TABLE = """
    CREATE TABLE places (
        id VARCHAR, name VARCHAR, basic_category VARCHAR, category VARCHAR, category_hierarchy VARCHAR[],
        confidence DOUBLE, operating_status VARCHAR, websites VARCHAR[], socials VARCHAR[], phones VARCHAR[],
        address VARCHAR, locality VARCHAR, postcode VARCHAR, brand VARCHAR, source_datasets VARCHAR[],
        source_updated VARCHAR, lon DOUBLE, lat DOUBLE
    )
"""
PLACES_QUERY = """
    SELECT p.id, p.name, p.basic_category, p.category,
           ARRAY(SELECT jsonb_array_elements_text(coalesce(r.record->'taxonomy'->'hierarchy', '[]'::jsonb))),
           p.confidence, p.operating_status,
           ARRAY(SELECT jsonb_array_elements_text(coalesce(p.websites, '[]'::jsonb))),
           ARRAY(SELECT jsonb_array_elements_text(coalesce(p.socials, '[]'::jsonb))),
           ARRAY(SELECT jsonb_array_elements_text(coalesce(p.phones, '[]'::jsonb))),
           p.address, p.locality, p.postcode, p.brand, p.source_datasets, p.source_updated,
           ST_X(p.geom), ST_Y(p.geom)
    FROM places.places p
    LEFT JOIN places.overture_records r ON r.region = p.region AND r.release = %(release)s AND r.id = p.id
    WHERE p.region = %(region)s AND p.valid_to IS NULL
    ORDER BY p.id
"""


def latest_release(conn, region):
    row = conn.execute("SELECT max(release) FROM places.overture_releases WHERE region = %s", (region,)).fetchone()
    if row is None or row[0] is None:
        raise RuntimeError(f"No Overture release loaded for {region}")
    return row[0]


def empty_to_none(values):
    return values if values else None


def export_places(conn, region, output_dir=EXPORT_DIR):
    release = latest_release(conn, region)
    rows = conn.execute(PLACES_QUERY, {"region": region, "release": release}).fetchall()
    for index in (4, 7, 8, 9):
        rows = [row[:index] + (empty_to_none(row[index]),) + row[index + 1:] for row in rows]
    output_dir.mkdir(parents=True, exist_ok=True)
    path = Path(output_dir) / f"{region}_{release}.parquet"
    con = duckdb.connect()
    con.execute(PLACES_TABLE)
    if rows:
        con.executemany(f"INSERT INTO places VALUES ({', '.join(['?'] * 18)})", rows)
    con.execute(f"COPY places TO '{path}' (FORMAT parquet)")
    return path, len(rows)


def export_buildings(conn, region, output_path):
    snapshot = conn.execute(
        "SELECT snapshot, osm_timestamp FROM buildings.osm_snapshots WHERE region = %s ORDER BY snapshot DESC LIMIT 1", (region,)
    ).fetchone()
    if snapshot is None:
        raise RuntimeError(f"No OpenStreetMap snapshot loaded for {region}")
    rows = conn.execute(
        "SELECT id, properties, ST_AsGeoJSON(geom, 7)::jsonb FROM buildings.buildings WHERE region = %s AND valid_to IS NULL ORDER BY id",
        (region,),
    ).fetchall()
    features = [{"type": "Feature", "id": id, "properties": properties, "geometry": geometry} for id, properties, geometry in rows]
    metadata = {
        "region": region,
        "source": "OpenStreetMap via Overpass API",
        "license": "ODbL 1.0",
        "snapshot": snapshot[0].isoformat(),
        "osm_timestamp": snapshot[1].isoformat() if snapshot[1] else None,
        "count": len(features),
    }
    output_path.parent.mkdir(parents=True, exist_ok=True)
    output_path.write_text(json.dumps({"type": "FeatureCollection", "metadata": metadata, "features": features}, separators=(",", ":")))
    return metadata


def main():
    parser = argparse.ArgumentParser(description="Export the current places and buildings from PostgreSQL for the map build.")
    parser.add_argument("--region", default="auckland_cbd")
    args = parser.parse_args()
    with connect() as conn:
        path, count = export_places(conn, args.region)
        print(f"Places: {count} | {path}")
        output = BUILDINGS_DIR / f"{args.region}.geojson"
        metadata = export_buildings(conn, args.region, output)
        print(f"Buildings: {metadata['count']} | snapshot {metadata['snapshot']} | {output}")


if __name__ == "__main__":
    main()
