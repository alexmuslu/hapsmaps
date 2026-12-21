import { SHOP_IMAGE, patternByHeight } from "./skin.js";

export function labelLayerId(layers) {
  const lastShapeIndex = layers.findLastIndex((layer) => layer.type !== "symbol");
  return layers.slice(lastShapeIndex + 1).find((layer) => layer.type === "symbol")?.id;
}

const HEIGHT = ["coalesce", ["get", "render_height"], 0];
const BASE = ["coalesce", ["get", "render_min_height"], 0];

export const VISIBLE_BUILDINGS = ["!", ["to-boolean", ["get", "hide_3d"]]];

export function capLayers({ prefix, source, sourceLayer, filter, minZoom, rimColor, rimHeight, roofColor, roofThickness, height = HEIGHT }) {
  const slab = (id, color, from, to) => ({
    id,
    type: "fill-extrusion",
    source,
    ...(sourceLayer ? { "source-layer": sourceLayer } : {}),
    ...(filter ? { filter } : {}),
    minzoom: minZoom,
    paint: {
      "fill-extrusion-color": color,
      "fill-extrusion-base": ["+", height, from],
      "fill-extrusion-height": ["+", height, to],
      "fill-extrusion-opacity": 1,
    },
  });
  return [slab(`${prefix}-rim`, rimColor, 0, rimHeight), slab(`${prefix}-roof`, roofColor, rimHeight, rimHeight + roofThickness)];
}

export function buildingLayer({ source, sourceLayer, color, opacity, minZoom, glassMinHeight, shopHeight = 0 }) {
  return {
    id: "buildings-3d",
    type: "fill-extrusion",
    source,
    ...(sourceLayer ? { "source-layer": sourceLayer } : {}),
    minzoom: minZoom,
    filter: ["all", VISIBLE_BUILDINGS, [">", HEIGHT, shopHeight]],
    paint: {
      "fill-extrusion-color": color,
      "fill-extrusion-pattern": patternByHeight(HEIGHT, glassMinHeight),
      "fill-extrusion-height": HEIGHT,
      "fill-extrusion-base": ["max", BASE, shopHeight],
      "fill-extrusion-opacity": opacity,
    },
  };
}

export function shopLayer({ source, sourceLayer, color, opacity, minZoom, shopHeight = 0 }) {
  return {
    id: "buildings-shop",
    type: "fill-extrusion",
    source,
    ...(sourceLayer ? { "source-layer": sourceLayer } : {}),
    minzoom: minZoom,
    filter: ["all", VISIBLE_BUILDINGS, ["<", BASE, shopHeight]],
    paint: {
      "fill-extrusion-color": color,
      "fill-extrusion-pattern": SHOP_IMAGE,
      "fill-extrusion-height": ["min", HEIGHT, shopHeight],
      "fill-extrusion-base": BASE,
      "fill-extrusion-opacity": opacity,
    },
  };
}

export function hideStyleBuildings(layers, sourceLayer = "building") {
  return layers.filter((layer) => layer["source-layer"] === sourceLayer).map((layer) => layer.id);
}

export function selectedBuildingSource() {
  return { type: "geojson", data: { type: "FeatureCollection", features: [] } };
}

export function selectedBuildingLayer({ selectedColor, selectedLift, minZoom }) {
  return {
    id: "buildings-selected",
    type: "fill-extrusion",
    source: "selected-building",
    minzoom: minZoom,
    paint: {
      "fill-extrusion-color": ["coalesce", ["get", "color"], selectedColor],
      "fill-extrusion-height": ["+", HEIGHT, selectedLift],
      "fill-extrusion-base": BASE,
      "fill-extrusion-opacity": 1,
    },
  };
}

export function filteredBuildingSource() {
  return { type: "geojson", data: { type: "FeatureCollection", features: [] } };
}

export function filteredBuildingLayer({ filteredLift, minZoom }) {
  return {
    id: "buildings-filtered",
    type: "fill-extrusion",
    source: "filtered-buildings",
    minzoom: minZoom,
    paint: {
      "fill-extrusion-color": ["get", "color"],
      "fill-extrusion-height": ["+", HEIGHT, filteredLift],
      "fill-extrusion-base": BASE,
      "fill-extrusion-opacity": 1,
    },
  };
}

const METRES_PER_DEGREE_LAT = 110540;
const metresPerDegreeLon = (lat) => 111320 * Math.cos((lat * Math.PI) / 180);

function polygons(geometry) {
  if (geometry.type === "Polygon") return [geometry.coordinates];
  if (geometry.type === "MultiPolygon") return geometry.coordinates;
  return [];
}

function centroid(ring) {
  const lon = ring.reduce((sum, [x]) => sum + x, 0) / ring.length;
  const lat = ring.reduce((sum, [, y]) => sum + y, 0) / ring.length;
  return [lon, lat];
}

function metresBetween([lon1, lat1], [lon2, lat2]) {
  return Math.hypot((lon2 - lon1) * metresPerDegreeLon((lat1 + lat2) / 2), (lat2 - lat1) * METRES_PER_DEGREE_LAT);
}

export function pickPolygon(geometry, point) {
  const candidates = polygons(geometry);
  const containing = candidates.find((polygon) => polygonContains(polygon, point));
  if (containing) return containing;
  return candidates.reduce(
    (best, polygon) => {
      const distance = metresBetween(centroid(polygon[0]), point);
      return distance < best.distance ? { polygon, distance } : best;
    },
    { polygon: undefined, distance: Infinity },
  ).polygon;
}

export function rayPolygon(geometry, properties, ground, camera) {
  if (!camera || camera[2] <= 0) return undefined;
  const candidates = polygons(geometry);
  const height = properties?.render_height ?? 0;
  const base = properties?.render_min_height ?? 0;
  const [cameraLon, cameraLat, cameraAltitude] = camera;
  for (let altitude = Math.min(height, cameraAltitude); altitude >= base; altitude -= 0.25) {
    const share = altitude / cameraAltitude;
    const point = [ground[0] + (cameraLon - ground[0]) * share, ground[1] + (cameraLat - ground[1]) * share];
    const hit = candidates.find((polygon) => polygonContains(polygon, point));
    if (hit) return hit;
  }
  return undefined;
}

function metresToRing(ring, [px, py]) {
  const kx = metresPerDegreeLon(py);
  let best = Infinity;
  for (let i = 1; i < ring.length; i++) {
    const [ax, ay] = ring[i - 1];
    const [bx, by] = ring[i];
    const [x, y] = [(px - ax) * kx, (py - ay) * METRES_PER_DEGREE_LAT];
    const [dx, dy] = [(bx - ax) * kx, (by - ay) * METRES_PER_DEGREE_LAT];
    const lengthSquared = dx * dx + dy * dy;
    const t = lengthSquared === 0 ? 0 : Math.max(0, Math.min(1, (x * dx + y * dy) / lengthSquared));
    best = Math.min(best, Math.hypot(x - t * dx, y - t * dy));
  }
  return best;
}

const EDGE_METRES = 0.3;
const strictlyInside = (polygon, point) => polygonContains(polygon, point) && metresToRing(polygon[0], point) > EDGE_METRES;
const insideOrOnEdge = (polygon, point) => polygonContains(polygon, point) || metresToRing(polygon[0], point) <= EDGE_METRES;

function polygonsOverlap(a, b, inside = strictlyInside) {
  return a[0].some((vertex) => inside(b, vertex)) || b[0].some((vertex) => inside(a, vertex));
}

function containedIn(inner, outer) {
  const vertices = inner[0];
  const inside = vertices.filter((vertex) => insideOrOnEdge(outer, vertex)).length;
  return inside / vertices.length >= 0.8 && polygonContains(outer, centroid(vertices));
}

const isHidden = (properties) => properties?.hide_3d === true || properties?.hide_3d === "true";
const key = (polygon) => JSON.stringify(polygon[0]);

function pieces(features) {
  const seen = new Set();
  return features
    .flatMap((feature) =>
      polygons(feature.geometry).map((polygon) => ({
        id: feature.id,
        polygon,
        properties: feature.properties,
        hidden: isHidden(feature.properties),
      })),
    )
    .filter((piece) => {
      const id = `${piece.id}|${piece.hidden}|${key(piece.polygon)}`;
      return !seen.has(id) && seen.add(id);
    });
}

export function allPolygons(features) {
  return pieces(features)
    .filter((piece) => !piece.hidden)
    .map((piece) => piece.polygon);
}

const top = (piece) => piece.properties?.render_height ?? 0;
const bottom = (piece) => piece.properties?.render_min_height ?? 0;

function restsOn(roof, body) {
  return bottom(roof) > 0 && bottom(roof) <= top(body) + 1 && top(body) >= bottom(roof) - 1 && polygonsOverlap(roof.polygon, body.polygon);
}

function samePiece(a, b) {
  return a.id === b.id && polygonsOverlap(a.polygon, b.polygon, polygonContains);
}

const MAX_OUTLINE_SQUARE_METRES = 6000;

function ringArea(ring) {
  const kx = metresPerDegreeLon(ring[0][1]);
  let twice = 0;
  for (let i = 1; i < ring.length; i++) {
    twice += ring[i - 1][0] * kx * ring[i][1] * METRES_PER_DEGREE_LAT - ring[i][0] * kx * ring[i - 1][1] * METRES_PER_DEGREE_LAT;
  }
  return Math.abs(twice / 2);
}

function grow(start, candidates, joins) {
  const group = [...start];
  const seen = new Set(group.map((piece) => key(piece.polygon)));
  let added = true;
  while (added) {
    added = false;
    for (const candidate of candidates) {
      if (seen.has(key(candidate.polygon))) continue;
      if (group.some((member) => joins(candidate, member))) {
        seen.add(key(candidate.polygon));
        group.push(candidate);
        added = true;
      }
    }
  }
  return group;
}

export function interiorPoint(polygon) {
  const ring = polygon[0];
  const middle = centroid(ring);
  if (polygonContains(polygon, middle)) return middle;
  for (let i = 0; i < ring.length; i++) {
    for (let j = i + 2; j < ring.length; j++) {
      const point = [(ring[i][0] + ring[j][0]) / 2, (ring[i][1] + ring[j][1]) / 2];
      if (polygonContains(polygon, point)) return point;
    }
  }
  return ring[0];
}

export function selectBuilding(features, seed, point, camera) {
  const first = rayPolygon(seed.geometry, seed.properties, point, camera) ?? pickPolygon(seed.geometry, point);
  if (!first) return { parts: [], footprints: [], anchor: undefined };
  const anchor = { id: seed.id, point: interiorPoint(first) };
  const all = pieces(features);
  const visible = all.filter((piece) => !piece.hidden);
  const start = visible.find((piece) => key(piece.polygon) === key(first)) ?? { id: seed.id, polygon: first, properties: seed.properties };

  const outline = all.find((piece) => piece.hidden && polygonContains(piece.polygon, centroid(first[0])));
  const outlines = outline ? grow([outline], all.filter((piece) => piece.hidden), samePiece) : [];
  const outlineArea = outlines.reduce((sum, piece) => sum + ringArea(piece.polygon[0]), 0);
  if (outlines.length > 0 && outlineArea <= MAX_OUTLINE_SQUARE_METRES) {
    const inside = (piece) => outlines.some((o) => polygonContains(o.polygon, centroid(piece.polygon[0])));
    const inOutline = visible.filter(inside);
    const seeds = inOutline.some((part) => key(part.polygon) === key(first)) ? inOutline : [start, ...inOutline];
    return {
      parts: grow(seeds, visible, samePiece),
      footprints: outlines.map((o) => o.polygon),
      anchor,
    };
  }

  const selected = grow(
    [start],
    visible,
    (candidate, part) =>
      samePiece(candidate, part) ||
      restsOn(candidate, part) ||
      restsOn(part, candidate) ||
      containedIn(candidate.polygon, part.polygon) ||
      containedIn(part.polygon, candidate.polygon),
  );
  return { parts: selected, footprints: selected.map((part) => part.polygon), anchor };
}

const MAX_MITER = 3;

function pushOut(ring, metres, grow) {
  const closed = ring.length > 1 && ring[0][0] === ring[ring.length - 1][0] && ring[0][1] === ring[ring.length - 1][1];
  const points = closed ? ring.slice(0, -1) : ring;
  const count = points.length;
  if (count < 3) return ring;
  const [lon0, lat0] = points[0];
  const kx = metresPerDegreeLon(lat0);
  const local = points.map(([lon, lat]) => [(lon - lon0) * kx, (lat - lat0) * METRES_PER_DEGREE_LAT]);
  let twiceArea = 0;
  for (let i = 0; i < count; i++) {
    const [x1, y1] = local[i];
    const [x2, y2] = local[(i + 1) % count];
    twiceArea += x1 * y2 - x2 * y1;
  }
  const side = (twiceArea > 0 ? 1 : -1) * (grow ? 1 : -1);
  const normal = (from, to) => {
    const dx = to[0] - from[0];
    const dy = to[1] - from[1];
    const length = Math.hypot(dx, dy) || 1;
    return [(side * dy) / length, (-side * dx) / length];
  };
  const moved = local.map((point, i) => {
    const [ax, ay] = normal(local[(i - 1 + count) % count], point);
    const [bx, by] = normal(point, local[(i + 1) % count]);
    const factor = Math.min(MAX_MITER, 1 / Math.max(1 + ax * bx + ay * by, 1 / MAX_MITER));
    return [lon0 + ((point[0] + (ax + bx) * metres * factor) / kx), lat0 + (point[1] + (ay + by) * metres * factor) / METRES_PER_DEGREE_LAT];
  });
  return closed ? [...moved, moved[0]] : moved;
}

export function highlightFeature({ polygon, properties }, metres = 0.3) {
  return {
    type: "Feature",
    geometry: { type: "Polygon", coordinates: polygon.map((ring, index) => pushOut(ring, metres, index === 0)) },
    properties: {
      render_height: properties?.render_height ?? 0,
      render_min_height: properties?.render_min_height ?? 0,
    },
  };
}

function ringContains(ring, [x, y]) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

function polygonContains([outer, ...holes], point) {
  return ringContains(outer, point) && !holes.some((hole) => ringContains(hole, point));
}

export function containsPoint(geometry, point) {
  if (geometry.type === "Polygon") return polygonContains(geometry.coordinates, point);
  if (geometry.type === "MultiPolygon") return geometry.coordinates.some((polygon) => polygonContains(polygon, point));
  return false;
}

export function emptyImage() {
  return { width: 1, height: 1, data: new Uint8Array(4) };
}
