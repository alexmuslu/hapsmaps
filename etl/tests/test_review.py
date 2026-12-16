import duckdb
import pytest

from hapsmaps.review import coverage, find_parquet, status_counts, threshold_counts, top_categories, write_sample


@pytest.fixture
def extract(tmp_path):
    path = tmp_path / "test_region_2026-11-18.0.parquet"
    con = duckdb.connect()
    con.sql(f"""
        COPY (
            SELECT * FROM (VALUES
                ('a', 'Cafe A', 'cafe', 'coffee_shop', 0.95, 'open', '1 Queen Street', ['https://a.nz'], ['https://facebook.com/a'], ['+641']),
                ('b', 'Bar B', 'bar', 'cocktail_bar', 0.75, 'open', NULL, []::VARCHAR[], []::VARCHAR[], []::VARCHAR[]),
                ('c', 'Cafe C', 'cafe', 'cafe', 0.65, NULL, '3 High Street', []::VARCHAR[], ['https://instagram.com/c'], []::VARCHAR[]),
                ('d', NULL, NULL, NULL, 0.0, 'permanently_closed', NULL, []::VARCHAR[], []::VARCHAR[], []::VARCHAR[])
            ) AS t(id, name, basic_category, category, confidence, operating_status, address, websites, socials, phones)
        ) TO '{path}' (FORMAT parquet)
    """)
    return path


def test_find_parquet_picks_latest_release(tmp_path):
    for release in ("2026-10-22.0", "2026-11-18.0"):
        (tmp_path / f"cbd_{release}.parquet").touch()
    assert find_parquet("cbd", tmp_path).name == "cbd_2026-11-18.0.parquet"


def test_find_parquet_missing(tmp_path):
    with pytest.raises(FileNotFoundError):
        find_parquet("cbd", tmp_path)


def test_coverage_counts(extract):
    row = coverage(duckdb.connect(), extract).iloc[0]
    assert row["total"] == 4
    assert row["with_name"] == 3
    assert row["with_website"] == 1
    assert row["with_social"] == 2
    assert row["with_phone"] == 1
    assert row["with_address"] == 2


def test_status_counts_treat_null_as_unknown(extract):
    counts = dict(status_counts(duckdb.connect(), extract).values.tolist())
    assert counts == {"open": 2, "unknown": 1, "permanently_closed": 1}


def test_threshold_counts(extract):
    df = threshold_counts(duckdb.connect(), extract, thresholds=(0.7, 0.9))
    assert df["places"].tolist() == [2, 1]
    assert df["open_places"].tolist() == [2, 1]


def test_top_categories(extract):
    df = top_categories(duckdb.connect(), extract)
    assert df.iloc[0]["basic_category"] == "cafe"
    assert df.iloc[0]["places"] == 2


def test_write_sample(extract, tmp_path):
    output = write_sample(duckdb.connect(), extract, tmp_path / "sample.csv", size=3)
    lines = output.read_text().strip().splitlines()
    assert lines[0].startswith("id,name,basic_category")
    assert len(lines) == 4
