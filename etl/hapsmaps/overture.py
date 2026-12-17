import argparse
import tomllib
from pathlib import Path

import duckdb

ROOT = Path(__file__).resolve().parents[2]
CONFIG_PATH = ROOT / "config" / "regions.toml"
OUTPUT_DIR = ROOT / "data" / "overture"
FULL_DIR = "full"
STAC_CATALOG = "https://stac.overturemaps.org/catalog.json"
SOURCES = {
    "azure": "az://release/{release}/theme=places/type=place/*",
    "s3": "s3://overturemaps-us-west-2/release/{release}/theme=places/type=place/*",
}


def load_region(key, path=CONFIG_PATH):
    with open(path, "rb") as f:
        regions = tomllib.load(f)
    if key not in regions:
        raise KeyError(f"Unknown region '{key}'. Available: {', '.join(sorted(regions))}")
    region = regions[key]
    if not (region["min_lon"] < region["max_lon"] and region["min_lat"] < region["max_lat"]):
        raise ValueError(f"Invalid bbox for region '{key}'")
    return region


def connect(source=None):
    con = duckdb.connect()
    con.sql("INSTALL spatial; LOAD spatial; INSTALL httpfs; LOAD httpfs;")
    if source == "azure":
        con.sql("INSTALL azure; LOAD azure;")
        con.sql("CREATE SECRET overture_azure (TYPE azure, PROVIDER config, ACCOUNT_NAME 'overturemapswestus2')")
    elif source == "s3":
        con.sql("SET s3_region = 'us-west-2'")
    con.sql("SET enable_progress_bar = true")
    con.sql("SET enable_progress_bar_print = true")
    return con


def latest_release(con, catalog=STAC_CATALOG):
    rows = con.sql(f"SELECT latest FROM read_json_auto('{catalog}')").fetchall()
    if not rows or not rows[0][0]:
        raise RuntimeError(f"No 'latest' release found in {catalog}")
    return rows[0][0]


def build_query(path, region):
    return f"""
        SELECT
            id,
            names.primary AS name,
            basic_category,
            taxonomy.primary AS category,
            taxonomy.hierarchy AS category_hierarchy,
            confidence,
            operating_status,
            websites,
            socials,
            phones,
            addresses[1].freeform AS address,
            addresses[1].locality AS locality,
            addresses[1].postcode AS postcode,
            brand.names.primary AS brand,
            list_sort(list_distinct(list_transform(list_filter(sources, lambda s: s.dataset <> 'Overture'), lambda s: s.dataset))) AS source_datasets,
            CAST(list_max(list_transform(list_filter(sources, lambda s: s.dataset <> 'Overture'), lambda s: s.update_time)) AS VARCHAR) AS source_updated,
            ST_X(geometry) AS lon,
            ST_Y(geometry) AS lat
        FROM read_parquet('{path}', hive_partitioning = true)
        WHERE {bbox_filter(region)}
    """


def bbox_filter(region):
    return (
        f"bbox.xmin >= {region['min_lon']} AND bbox.xmax <= {region['max_lon']} "
        f"AND bbox.ymin >= {region['min_lat']} AND bbox.ymax <= {region['max_lat']}"
    )


def full_query(path, region):
    return f"SELECT * FROM read_parquet('{path}', hive_partitioning = true) WHERE {bbox_filter(region)}"


def choose_release(cli_release, region, latest):
    return cli_release or region.get("release") or latest()


def extract(region_key, release, source, output_dir=OUTPUT_DIR):
    region = load_region(region_key)
    con = connect(source)
    release = choose_release(release, region, lambda: latest_release(con))
    path = SOURCES[source].format(release=release)
    full_path = output_dir / FULL_DIR / f"{region_key}_{release}.parquet"
    parquet_path = output_dir / f"{region_key}_{release}.parquet"
    full_path.parent.mkdir(parents=True, exist_ok=True)

    print(f"Region: {region['name']} | release: {release} | source: {source}")
    con.sql(f"COPY ({full_query(path, region)}) TO '{full_path}' (FORMAT parquet)")
    con.sql(f"COPY ({build_query(full_path, region)}) TO '{parquet_path}' (FORMAT parquet)")

    count = con.sql(f"SELECT count(*) FROM read_parquet('{parquet_path}')").fetchall()[0][0]
    print(f"Places: {count}")
    print(f"Parquet: {parquet_path}")
    print(f"Full archive: {full_path}")
    return count


def main():
    parser = argparse.ArgumentParser(description="Extract Overture places for a configured region.")
    parser.add_argument("--region", default="auckland_cbd")
    parser.add_argument("--release", default=None, help="Overture release, e.g. 2026-12-16.0 (default: region release, then latest)")
    parser.add_argument("--source", choices=sorted(SOURCES), default="azure")
    args = parser.parse_args()
    extract(args.region, args.release, args.source)


if __name__ == "__main__":
    main()
