import argparse
import datetime
import decimal
import hashlib
import json
import re
from pathlib import Path

import duckdb
import shapely

from hapsmaps.buildings import OUTPUT_DIR as BUILDINGS_DIR
from hapsmaps.buildings import latest_raw
from hapsmaps.db import connect
from hapsmaps.overture import FULL_DIR, load_region
from hapsmaps.quality import check_buildings, check_places
from hapsmaps.overture import OUTPUT_DIR as OVERTURE_DIR

PLACE_COLUMNS = [
    "name",
    "basic_category",
    "category",
    "confidence",
    "operating_status",
    "address",
    "locality",
    "postcode",
    "brand",
    "websites",
    "socials",
    "phones",
    "source_datasets",
    "source_updated",
]
JSON_COLUMNS = {"websites", "socials", "phones"}
SNAPSHOT_DATE = re.compile(r"_(\d{4}-\d{2}-\d{2})\.json$")


def plain(value):
    if isinstance(value, (bytes, bytearray, memoryview)):
        return shapely.from_wkb(bytes(value)).__geo_interface__
    if isinstance(value, dict):
        return {key: plain(item) for key, item in value.items()}
    if isinstance(value, (list, tuple)):
        return [plain(item) for item in value]
    if isinstance(value, (datetime.date, datetime.datetime)):
        return value.isoformat()
    if isinstance(value, decimal.Decimal):
        return float(value)
    return value


def row_hash(values):
    return hashlib.sha256(json.dumps(values, sort_keys=True, ensure_ascii=False, default=str).encode()).hexdigest()


def read_parquet(path):
    con = duckdb.connect()
    try:
        con.sql("SET enable_geoparquet_conversion = false")
    except duckdb.Error:
        pass
    relation = con.sql(f"SELECT * FROM read_parquet('{Path(path)}')")
    columns = relation.columns
    return [dict(zip(columns, row)) for row in relation.fetchall()]


def already_loaded(conn, sql, params):
    return conn.execute(sql, params).fetchone() is not None


def apply_scd2(conn, table, key_column, region, current, valid_from, insert_sql, insert_params):
    existing = {row[0]: row[1] for row in conn.execute(
        f"SELECT {key_column}, row_hash FROM {table} WHERE region = %s AND valid_to IS NULL", (region,)
    )}
    gone = [key for key in existing if key not in current]
    changed = [key for key, item in current.items() if key in existing and existing[key] != item["row_hash"]]
    added = [key for key in current if key not in existing]
    to_close = gone + changed
    if to_close:
        conn.execute(
            f"UPDATE {table} SET valid_to = %s WHERE region = %s AND valid_to IS NULL AND {key_column} = ANY(%s)",
            (valid_from, region, to_close),
        )
    to_insert = changed + added
    if to_insert:
        with conn.cursor() as cur:
            cur.executemany(insert_sql, [insert_params(current[key]) for key in to_insert])
    return {"added": len(added), "changed": len(changed), "removed": len(gone), "unchanged": len(existing) - len(gone) - len(changed)}


def current_count(conn, table, region):
    return conn.execute(f"SELECT count(*) FROM {table} WHERE region = %s AND valid_to IS NULL", (region,)).fetchone()[0]


def load_overture(conn, region, release, full_path, places_path, bounds=None):
    with conn.transaction():
        if already_loaded(conn, "SELECT 1 FROM places.overture_releases WHERE region = %s AND release = %s", (region, release)):
            return None
        records = read_parquet(full_path)
        place_rows = read_parquet(places_path)
        if bounds is not None:
            check_places(place_rows, bounds, current_count(conn, "places.places", region))
        conn.execute(
            "INSERT INTO places.overture_releases (region, release, record_count) VALUES (%s, %s, %s)",
            (region, release, len(records)),
        )
        with conn.cursor() as cur:
            with cur.copy("COPY places.overture_records (region, release, id, record) FROM STDIN") as copy:
                for record in records:
                    copy.write_row((region, release, record["id"], json.dumps(plain(record), ensure_ascii=False)))
        current = {}
        for row in place_rows:
            values = {column: plain(row.get(column)) for column in PLACE_COLUMNS}
            values["lon"], values["lat"] = row["lon"], row["lat"]
            current[row["id"]] = {"id": row["id"], **values, "row_hash": row_hash(values)}

        def params(item):
            return (
                item["id"], region,
                *[json.dumps(item[c]) if c in JSON_COLUMNS and item[c] is not None else item[c] for c in PLACE_COLUMNS],
                item["lon"], item["lat"], item["row_hash"], release,
            )

        insert_sql = (
            f"INSERT INTO places.places (id, region, {', '.join(PLACE_COLUMNS)}, geom, row_hash, valid_from) "
            f"VALUES (%s, %s, {', '.join(['%s'] * len(PLACE_COLUMNS))}, ST_SetSRID(ST_MakePoint(%s, %s), 4326), %s, %s)"
        )
        changes = apply_scd2(conn, "places.places", "id", region, current, release, insert_sql, params)
    return {"records": len(records), **changes}


def snapshot_date(raw_path):
    match = SNAPSHOT_DATE.search(Path(raw_path).name)
    if not match:
        raise ValueError(f"No snapshot date in {Path(raw_path).name}")
    return datetime.date.fromisoformat(match.group(1))


def load_buildings(conn, region, raw_path, geojson_path):
    snapshot = snapshot_date(raw_path)
    with conn.transaction():
        if already_loaded(conn, "SELECT 1 FROM buildings.osm_snapshots WHERE region = %s AND snapshot = %s", (region, snapshot)):
            return None
        payload = json.loads(Path(raw_path).read_text())
        elements = payload.get("elements", [])
        features = json.loads(Path(geojson_path).read_text())["features"]
        check_buildings(features, current_count(conn, "buildings.buildings", region))
        conn.execute(
            "INSERT INTO buildings.osm_snapshots (region, snapshot, osm_timestamp, element_count) VALUES (%s, %s, %s, %s)",
            (region, snapshot, payload.get("osm3s", {}).get("timestamp_osm_base"), len(elements)),
        )
        with conn.cursor() as cur:
            with cur.copy("COPY buildings.osm_elements (region, snapshot, id, element) FROM STDIN") as copy:
                for element in elements:
                    copy.write_row((region, snapshot, f"{element['type'][0]}{element['id']}", json.dumps(element, ensure_ascii=False)))
        current = {}
        for feature in features:
            values = {"properties": feature["properties"], "geometry": feature["geometry"]}
            current[feature["id"]] = {"id": feature["id"], **values, "row_hash": row_hash(values)}

        def params(item):
            return (item["id"], region, json.dumps(item["properties"]), json.dumps(item["geometry"]), item["row_hash"], snapshot)

        insert_sql = (
            "INSERT INTO buildings.buildings (id, region, properties, geom, row_hash, valid_from) "
            "VALUES (%s, %s, %s, ST_Multi(ST_SetSRID(ST_GeomFromGeoJSON(%s), 4326)), %s, %s)"
        )
        changes = apply_scd2(conn, "buildings.buildings", "id", region, current, snapshot, insert_sql, params)
    return {"elements": len(elements), **changes}


def has_snapshot_since(conn, region, day):
    row = conn.execute("SELECT 1 FROM buildings.osm_snapshots WHERE region = %s AND snapshot >= %s", (region, day)).fetchone()
    return row is not None


def report(label, result):
    if result is None:
        print(f"{label}: already loaded, skipped")
    else:
        print(f"{label}: " + " | ".join(f"{key} {value}" for key, value in result.items()))


def main():
    parser = argparse.ArgumentParser(description="Load the local Overture and OpenStreetMap extracts into PostgreSQL.")
    parser.add_argument("--region", default="auckland_cbd")
    parser.add_argument("--snapshot-this-month", action="store_true", help="print true if the database already has a building snapshot from this month")
    args = parser.parse_args()
    if args.snapshot_this_month:
        with connect() as conn:
            print("true" if has_snapshot_since(conn, args.region, datetime.date.today().replace(day=1)) else "false")
        return
    region = load_region(args.region)
    release = region["release"]
    full_path = OVERTURE_DIR / FULL_DIR / f"{args.region}_{release}.parquet"
    places_path = OVERTURE_DIR / f"{args.region}_{release}.parquet"
    raw_path = latest_raw(args.region)
    geojson_path = BUILDINGS_DIR / f"{args.region}.geojson"
    with connect() as conn:
        report(f"Overture {release}", load_overture(conn, args.region, release, full_path, places_path, region))
        if raw_path is None or not geojson_path.exists():
            print("OpenStreetMap: no new extract, keeping the snapshot in the database")
        else:
            report(f"OpenStreetMap {snapshot_date(raw_path)}", load_buildings(conn, args.region, raw_path, geojson_path))


if __name__ == "__main__":
    main()
