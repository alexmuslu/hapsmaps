import base64
import binascii
import re

from hapsapi.problems import Problem

DEFAULT_REGION = "auckland_cbd"
DEFAULT_LIMIT = 50
MAX_LIMIT = 100
PLACE_ID = re.compile(r"[A-Za-z0-9-]{1,64}")
REGION = re.compile(r"[a-z0-9_]{1,64}")
LIST_PARAMETERS = {"region", "ids", "limit", "cursor"}


def encode_cursor(place_id):
    return base64.urlsafe_b64encode(place_id.encode()).decode().rstrip("=")


def decode_cursor(cursor):
    try:
        place_id = base64.b64decode(cursor + "=" * (-len(cursor) % 4), altchars=b"-_", validate=True).decode()
    except (binascii.Error, ValueError):
        place_id = ""
    if not PLACE_ID.fullmatch(place_id):
        raise Problem(400, "cursor is not valid")
    return place_id


def parse_place_id(value):
    if not PLACE_ID.fullmatch(value or ""):
        raise Problem(400, "id is not valid")
    return value


def parse_ids(value):
    ids = sorted(set(value.split(",")))
    if len(ids) > MAX_LIMIT:
        raise Problem(400, f"ids can hold at most {MAX_LIMIT} values")
    if not all(PLACE_ID.fullmatch(place_id) for place_id in ids):
        raise Problem(400, "ids must be a comma-separated list of place ids")
    return ids


def parse_limit(value):
    if not re.fullmatch(r"[0-9]{1,3}", value) or not 1 <= int(value) <= MAX_LIMIT:
        raise Problem(400, f"limit must be a number from 1 to {MAX_LIMIT}")
    return int(value)


def parse_list_query(params):
    unknown = sorted(set(params) - LIST_PARAMETERS)
    if unknown:
        raise Problem(400, f"unknown query parameter: {unknown[0][:64]}")
    region = params.get("region", DEFAULT_REGION)
    if not REGION.fullmatch(region):
        raise Problem(400, "region is not valid")
    ids = parse_ids(params["ids"]) if "ids" in params else None
    default_limit = MAX_LIMIT if ids is not None else DEFAULT_LIMIT
    return {
        "region": region,
        "ids": ids,
        "limit": parse_limit(params["limit"]) if "limit" in params else default_limit,
        "after": decode_cursor(params["cursor"]) if "cursor" in params else None,
    }
