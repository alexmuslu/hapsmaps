import pandas as pd
import pandera.pandas as pa

MAX_DROP = 0.3


class QualityError(Exception):
    pass


def places_schema(region):
    return pa.DataFrameSchema(
        {
            "id": pa.Column(str, nullable=False, unique=True),
            "confidence": pa.Column(float, pa.Check.in_range(0, 1), nullable=True),
            "lon": pa.Column(float, pa.Check.in_range(region["min_lon"], region["max_lon"]), nullable=False),
            "lat": pa.Column(float, pa.Check.in_range(region["min_lat"], region["max_lat"]), nullable=False),
        },
        checks=pa.Check(lambda df: df["name"].notna().mean() >= 0.9, error="fewer than 90% of places have a name"),
    )


BUILDINGS_SCHEMA = pa.DataFrameSchema(
    {
        "id": pa.Column(str, nullable=False, unique=True),
        "render_height": pa.Column(float, pa.Check.in_range(0, 400), nullable=False),
        "render_min_height": pa.Column(float, pa.Check.ge(0), nullable=False),
        "geometry_type": pa.Column(str, pa.Check.isin(["Polygon", "MultiPolygon"]), nullable=False),
    },
    checks=pa.Check(lambda df: (df["render_min_height"] <= df["render_height"]).all(), error="a building starts above its top"),
)


def check_count(kind, new, previous):
    if new == 0:
        raise QualityError(f"{kind}: the new data is empty")
    if previous and new < previous * (1 - MAX_DROP):
        raise QualityError(f"{kind}: {new} rows is more than {int(MAX_DROP * 100)}% below the current {previous}")


def validate(kind, schema, frame):
    try:
        schema.validate(frame, lazy=True)
    except pa.errors.SchemaErrors as error:
        cases = error.failure_cases[["column", "check", "failure_case"]].head(10).to_string(index=False)
        raise QualityError(f"{kind}: {len(error.failure_cases)} failed checks\n{cases}") from None


def check_places(rows, region, previous_count):
    frame = pd.DataFrame(
        {
            "id": [row["id"] for row in rows],
            "name": [row.get("name") for row in rows],
            "confidence": pd.Series([row.get("confidence") for row in rows], dtype="float64"),
            "lon": pd.Series([row.get("lon") for row in rows], dtype="float64"),
            "lat": pd.Series([row.get("lat") for row in rows], dtype="float64"),
        }
    )
    check_count("places", len(frame), previous_count)
    validate("places", places_schema(region), frame)


def check_buildings(features, previous_count):
    frame = pd.DataFrame(
        {
            "id": [feature.get("id") for feature in features],
            "render_height": pd.Series([feature["properties"].get("render_height") for feature in features], dtype="float64"),
            "render_min_height": pd.Series([feature["properties"].get("render_min_height") for feature in features], dtype="float64"),
            "geometry_type": [(feature.get("geometry") or {}).get("type") for feature in features],
        }
    )
    check_count("buildings", len(frame), previous_count)
    validate("buildings", BUILDINGS_SCHEMA, frame)
