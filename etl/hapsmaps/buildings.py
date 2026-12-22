import argparse
import contextlib
import json
import re
import socket
import time
import urllib.error
import urllib.parse
import urllib.request
from datetime import date
from pathlib import Path

from pyproj import Transformer
from shapely import STRtree
from shapely.geometry import MultiPolygon, Polygon, shape
from shapely.ops import transform, unary_union

from hapsmaps.overture import load_region

ROOT = Path(__file__).resolve().parents[2]
RAW_DIR = ROOT / "data" / "osm"
OUTPUT_DIR = ROOT / "data" / "buildings"
PINS_DIR = ROOT / "data" / "pins"
OVERPASS_URLS = (
    "https://overpass-api.de/api/interpreter",
    "https://overpass.kumi.systems/api/interpreter",
    "https://overpass.osm.jp/api/interpreter",
)
RETRY_WAITS = (30, 90)
OVERPASS_ERROR = re.compile(r"Error</strong>:\s*([^<]+)", re.IGNORECASE)
USER_AGENT = "hapsmaps-etl (https://github.com/alexmuslu/hapsmaps)"
METRES_PER_LEVEL = 3.66
DEFAULT_HEIGHT = 5.0
PROJECTED_CRS = 2193
REST_MIN_AREA = 10.0
REST_MIN_SHARE = 0.05
SLIVER_METRES = 0.3

TO_METRES = Transformer.from_crs(4326, PROJECTED_CRS, always_xy=True).transform
TO_DEGREES = Transformer.from_crs(PROJECTED_CRS, 4326, always_xy=True).transform


def overpass_query(region):
    box = f"{region['min_lat']},{region['min_lon']},{region['max_lat']},{region['max_lon']}"
    return (
        "[out:json][timeout:180];("
        f'way["building"]({box});relation["building"]["type"="multipolygon"]({box});'
        f'way["building:part"]({box});relation["building:part"]["type"="multipolygon"]({box});'
        ");out geom;"
    )


def check_payload(payload):
    try:
        data = json.loads(payload)
    except ValueError:
        detail = overpass_error(payload)
        raise ValueError(f"not JSON: {detail}" if detail else f"not JSON: {payload[:200]!r}") from None
    elements = data.get("elements") if isinstance(data, dict) else None
    if not elements:
        remark = data.get("remark", "") if isinstance(data, dict) else ""
        raise ValueError(f"no elements in response {remark}".strip())


@contextlib.contextmanager
def ipv4_only():
    original = socket.getaddrinfo

    def getaddrinfo(host, port, family=0, *args, **kwargs):
        return original(host, port, socket.AF_INET, *args, **kwargs)

    socket.getaddrinfo = getaddrinfo
    try:
        yield
    finally:
        socket.getaddrinfo = original


def describe(error):
    body = b""
    if isinstance(error, urllib.error.HTTPError):
        try:
            body = error.read() or b""
        except OSError:
            body = b""
        detail = overpass_error(body)
        return f"HTTP {error.code} {error.reason}" + (f": {detail}" if detail else "")
    if isinstance(error, ValueError):
        return str(error)
    return f"{type(error).__name__}: {getattr(error, 'reason', error)}"


def overpass_error(payload):
    match = OVERPASS_ERROR.search(payload.decode("utf-8", "replace") if isinstance(payload, bytes) else str(payload))
    return " ".join(match.group(1).split()) if match else ""


def download(query, urls=OVERPASS_URLS, waits=RETRY_WAITS, opener=urllib.request.urlopen, sleep=time.sleep):
    body = urllib.parse.urlencode({"data": query}).encode()
    errors = []
    rounds = len(waits) + 1
    with ipv4_only():
        for attempt in range(rounds):
            for url in urls:
                request = urllib.request.Request(url, data=body, headers={"User-Agent": USER_AGENT})
                try:
                    with opener(request, timeout=300) as response:
                        payload = response.read()
                    check_payload(payload)
                    print(f"Overpass response from {url}: {len(payload) / 1024:.0f} KiB")
                    return payload
                except (urllib.error.URLError, TimeoutError, ConnectionError, ValueError) as error:
                    message = f"round {attempt + 1}/{rounds} {url}: {describe(error)}"
                    errors.append(message)
                    print(f"Overpass request failed: {message}")
            if attempt < rounds - 1:
                sleep(waits[attempt])
    raise RuntimeError("All Overpass endpoints failed:\n" + "\n".join(errors))


def fetch(region_key, region, raw_dir=RAW_DIR, today=None):
    payload = download(overpass_query(region))
    raw_dir.mkdir(parents=True, exist_ok=True)
    path = raw_dir / f"{region_key}_buildings_{(today or date.today()).isoformat()}.json"
    path.write_bytes(payload)
    return path


def latest_raw(region_key, raw_dir=RAW_DIR):
    files = sorted(raw_dir.glob(f"{region_key}_buildings_*.json"))
    return files[-1] if files else None


def parse_metres(value):
    if value is None:
        return None
    text = str(value).strip().lower().replace(",", ".")
    if "'" in text or "ft" in text:
        return None
    match = re.fullmatch(r"(-?\d+(?:\.\d+)?)\s*m?", text)
    return float(match.group(1)) if match else None


def heights(tags):
    levels = parse_metres(tags.get("building:levels"))
    min_level = parse_metres(tags.get("building:min_level"))
    top = parse_metres(tags.get("height"))
    if top is None and levels is not None:
        top = levels * METRES_PER_LEVEL
    bottom = parse_metres(tags.get("min_height"))
    if bottom is None and min_level is not None:
        bottom = min_level * METRES_PER_LEVEL
    bottom = max(bottom or 0.0, 0.0)
    top = top if top is not None else DEFAULT_HEIGHT
    if top <= bottom:
        top = bottom + METRES_PER_LEVEL
    return round(top, 1), round(bottom, 1)


def assemble_rings(lines):
    rings = []
    pending = [list(line) for line in lines if len(line) >= 2]
    while pending:
        ring = pending.pop(0)
        changed = True
        while ring[0] != ring[-1] and changed:
            changed = False
            for i, line in enumerate(pending):
                if line[0] == ring[-1]:
                    ring += line[1:]
                elif line[-1] == ring[-1]:
                    ring += line[::-1][1:]
                elif line[-1] == ring[0]:
                    ring = line[:-1] + ring
                elif line[0] == ring[0]:
                    ring = line[::-1][:-1] + ring
                else:
                    continue
                pending.pop(i)
                changed = True
                break
        if ring[0] == ring[-1] and len(ring) >= 4:
            rings.append(ring)
    return rings


def points(geometry):
    return [(node["lon"], node["lat"]) for node in geometry or []]


def element_shape(element):
    if element["type"] == "way":
        ring = points(element.get("geometry"))
        if len(ring) < 4 or ring[0] != ring[-1]:
            return None
        polygon = Polygon(ring)
        if not polygon.is_valid:
            polygon = polygon.buffer(0)
        return None if polygon.is_empty else polygon
    members = element.get("members", [])
    outers = assemble_rings([points(m.get("geometry")) for m in members if m.get("type") == "way" and m.get("role") != "inner"])
    inners = [Polygon(ring) for ring in assemble_rings([points(m.get("geometry")) for m in members if m.get("type") == "way" and m.get("role") == "inner"])]
    polygons = []
    for ring in outers:
        outer = Polygon(ring)
        holes = [inner.exterior.coords for inner in inners if outer.contains(inner.representative_point())]
        polygon = Polygon(ring, holes)
        polygons.append(polygon if polygon.is_valid else polygon.buffer(0))
    polygons = [p for p in polygons if not p.is_empty]
    if not polygons:
        return None
    return polygons[0] if len(polygons) == 1 else MultiPolygon([g for p in polygons for g in getattr(p, "geoms", [p])])


def inset(geometry, metres):
    if metres <= 0:
        return geometry
    projected = transform(TO_METRES, geometry)
    if projected.length == 0:
        return geometry
    amount = min(metres, projected.area / projected.length / 2)
    shrunk = projected.buffer(-amount, join_style="mitre", mitre_limit=3)
    if shrunk.is_empty or shrunk.area <= 0:
        return geometry
    return transform(TO_DEGREES, shrunk)


def rounded(geometry, digits=7):
    def fix(coords):
        return [[round(x, digits), round(y, digits)] for x, y in coords]

    def polygon(p):
        return [fix(p.exterior.coords), *[fix(r.coords) for r in p.interiors]]

    if geometry.geom_type == "Polygon":
        return {"type": "Polygon", "coordinates": polygon(geometry)}
    return {"type": "MultiPolygon", "coordinates": [polygon(p) for p in geometry.geoms]}


def build_features(elements, shrink_metres):
    items = []
    for element in elements:
        tags = element.get("tags", {})
        is_outline = tags.get("building", "no") != "no"
        is_part = tags.get("building:part", "no") != "no" and not is_outline
        if not (is_outline or is_part):
            continue
        geometry = element_shape(element)
        if geometry is None or geometry.is_empty:
            continue
        top, bottom = heights(tags)
        items.append({"id": f"{element['type'][0]}{element['id']}", "part": is_part, "geometry": geometry, "top": top, "bottom": bottom})
    for item in items:
        item["shrunk"] = inset(item["geometry"], shrink_metres)
    parts = [item for item in items if item["part"]]
    tree = STRtree([part["geometry"].representative_point() for part in parts]) if parts else None
    features = []
    for item in items:
        properties = {"id": item["id"], "render_height": item["top"], "render_min_height": item["bottom"]}
        inside = [] if item["part"] or tree is None else [parts[i] for i in tree.query(item["geometry"], predicate="contains")]
        if item["part"]:
            properties["part"] = True
        elif inside:
            properties["hide_3d"] = True
        features.append({"type": "Feature", "id": item["id"], "properties": properties, "geometry": rounded(item["shrunk"])})
        rest = uncovered(item["shrunk"], [part["shrunk"] for part in inside]) if inside else None
        if rest is not None:
            rest_properties = {"id": f"{item['id']}-rest", "render_height": item["top"], "render_min_height": item["bottom"], "rest_of": item["id"]}
            features.append({"type": "Feature", "id": rest_properties["id"], "properties": rest_properties, "geometry": rounded(rest)})
    return features


def uncovered(outline, parts):
    outline_metres = transform(TO_METRES, outline)
    covered = unary_union([transform(TO_METRES, part) for part in parts])
    rest = outline_metres.difference(covered).buffer(-SLIVER_METRES, join_style="mitre").buffer(SLIVER_METRES, join_style="mitre")
    rest = rest.intersection(outline_metres)
    polygons = [g for g in getattr(rest, "geoms", [rest]) if g.geom_type == "Polygon" and g.area >= REST_MIN_AREA]
    if not polygons or sum(g.area for g in polygons) < REST_MIN_SHARE * outline_metres.area:
        return None
    merged = polygons[0] if len(polygons) == 1 else MultiPolygon(polygons)
    return transform(TO_DEGREES, merged)


def building_at(features, lon, lat, tolerance_metres=15):
    point = transform(TO_METRES, shape({"type": "Point", "coordinates": [lon, lat]}))
    best = None
    for feature in features:
        if feature["properties"].get("hide_3d"):
            continue
        distance = transform(TO_METRES, shape(feature["geometry"])).distance(point)
        if distance > tolerance_metres:
            continue
        key = (round(distance), -feature["properties"]["render_height"])
        if best is None or key < best[0]:
            best = (key, feature)
    return best[1] if best else None


def heights_of(pattern, pins, buildings):
    matcher = re.compile(pattern, re.IGNORECASE)
    results = []
    for pin in pins:
        name = pin["properties"].get("name", "")
        if matcher.search(name):
            building = building_at(buildings, *pin["geometry"]["coordinates"])
            results.append((name, building["properties"]["render_height"] if building else None))
    return results


def build_buildings(region_key, raw_path, shrink_metres, output_path):
    payload = json.loads(Path(raw_path).read_text())
    features = build_features(payload.get("elements", []), shrink_metres)
    metadata = {
        "region": region_key,
        "source": "OpenStreetMap via Overpass API",
        "license": "ODbL 1.0",
        "osm_timestamp": payload.get("osm3s", {}).get("timestamp_osm_base"),
        "shrink_metres": shrink_metres,
        "count": len(features),
    }
    output_path.parent.mkdir(parents=True, exist_ok=True)
    output_path.write_text(json.dumps({"type": "FeatureCollection", "metadata": metadata, "features": features}, separators=(",", ":")))
    return metadata


def main():
    parser = argparse.ArgumentParser(description="Fetch OpenStreetMap buildings for a region and write inset footprints as GeoJSON.")
    parser.add_argument("--region", default="auckland_cbd")
    parser.add_argument("--fetch", action="store_true", help="download a fresh copy from the Overpass API")
    parser.add_argument("--height-of", help="print the height of the building under each pin whose name matches this pattern")
    args = parser.parse_args()

    if args.height_of:
        pins = json.loads((PINS_DIR / f"{args.region}.geojson").read_text())["features"]
        buildings = json.loads((OUTPUT_DIR / f"{args.region}.geojson").read_text())["features"]
        for name, height in heights_of(args.height_of, pins, buildings):
            print(f"HEIGHT {height} | {name}")
        return

    region = load_region(args.region)
    raw_path = latest_raw(args.region)
    if args.fetch or raw_path is None:
        raw_path = fetch(args.region, region)
        print(f"Downloaded: {raw_path} ({raw_path.stat().st_size / 1024:.0f} KiB)")
    output_path = OUTPUT_DIR / f"{args.region}.geojson"
    metadata = build_buildings(args.region, raw_path, region.get("shrink_metres", 0), output_path)
    print(f"Buildings: {metadata['count']} | OSM data as of {metadata['osm_timestamp']} | inset {metadata['shrink_metres']} m")
    print(f"GeoJSON: {output_path} ({output_path.stat().st_size / 1024:.0f} KiB)")


if __name__ == "__main__":
    main()
