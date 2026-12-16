import argparse
from pathlib import Path

import duckdb

from hapsmaps.overture import OUTPUT_DIR

THRESHOLDS = (0.5, 0.6, 0.7, 0.8, 0.9)
SAMPLE_COLUMNS = "id, name, basic_category, category, confidence, operating_status, address, websites, socials, phones"


def find_parquet(region_key, data_dir=OUTPUT_DIR):
    files = sorted(Path(data_dir).glob(f"{region_key}_*.parquet"))
    if not files:
        raise FileNotFoundError(f"No extract for '{region_key}' in {data_dir}. Run hapsmaps.overture first.")
    return files[-1]


def coverage(con, path):
    return con.sql(f"""
        SELECT
            count(*) AS total,
            count(name) AS with_name,
            count(basic_category) AS with_basic_category,
            count(category) AS with_category,
            count(*) FILTER (len(websites) > 0) AS with_website,
            count(*) FILTER (len(socials) > 0) AS with_social,
            count(*) FILTER (len(phones) > 0) AS with_phone,
            count(address) AS with_address
        FROM read_parquet('{path}')
    """).df()


def status_counts(con, path):
    return con.sql(f"""
        SELECT coalesce(operating_status, 'unknown') AS operating_status, count(*) AS places
        FROM read_parquet('{path}')
        GROUP BY 1
        ORDER BY places DESC
    """).df()


def threshold_counts(con, path, thresholds=THRESHOLDS):
    selects = " UNION ALL ".join(
        f"""SELECT {t} AS min_confidence,
                count(*) FILTER (confidence >= {t}) AS places,
                count(*) FILTER (confidence >= {t} AND coalesce(operating_status, 'open') = 'open') AS open_places
            FROM read_parquet('{path}')"""
        for t in thresholds
    )
    return con.sql(f"{selects} ORDER BY min_confidence").df()


def top_categories(con, path, limit=25):
    return con.sql(f"""
        SELECT coalesce(basic_category, 'unknown') AS basic_category,
               count(*) AS places,
               round(avg(confidence), 2) AS avg_confidence
        FROM read_parquet('{path}')
        GROUP BY 1
        ORDER BY places DESC
        LIMIT {limit}
    """).df()


def write_sample(con, path, output_path, size=200):
    con.sql(f"""
        COPY (
            SELECT {SAMPLE_COLUMNS}
            FROM read_parquet('{path}')
            USING SAMPLE {size} ROWS (reservoir, 42)
        ) TO '{output_path}' (HEADER, DELIMITER ',')
    """)
    return output_path


def main():
    parser = argparse.ArgumentParser(description="Summarise an Overture places extract.")
    parser.add_argument("--region", default="auckland_cbd")
    args = parser.parse_args()

    path = find_parquet(args.region)
    con = duckdb.connect()
    sample_path = write_sample(con, path, path.with_name(f"{args.region}_sample.csv"))

    print(f"Extract: {path.name}\n")
    print("Coverage\n" + coverage(con, path).T.to_string(header=False) + "\n")
    print("Operating status\n" + status_counts(con, path).to_string(index=False) + "\n")
    print("Confidence thresholds\n" + threshold_counts(con, path).to_string(index=False) + "\n")
    print("Top categories\n" + top_categories(con, path).to_string(index=False) + "\n")
    print(f"Sample CSV: {sample_path}")


if __name__ == "__main__":
    main()
