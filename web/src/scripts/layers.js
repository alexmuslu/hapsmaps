export function labelLayerId(layers) {
  const lastShapeIndex = layers.findLastIndex((layer) => layer.type !== "symbol");
  return layers.slice(lastShapeIndex + 1).find((layer) => layer.type === "symbol")?.id;
}

const HEIGHT = ["coalesce", ["get", "render_height"], 0];
const BASE = ["coalesce", ["get", "render_min_height"], 0];

export function buildingLayer({ source, sourceLayer, color, opacity, minZoom }) {
  return {
    id: "buildings-3d",
    type: "fill-extrusion",
    source,
    "source-layer": sourceLayer,
    minzoom: minZoom,
    paint: {
      "fill-extrusion-color": color,
      "fill-extrusion-height": HEIGHT,
      "fill-extrusion-base": BASE,
      "fill-extrusion-opacity": opacity,
    },
  };
}

export function selectedBuildingSource() {
  return { type: "geojson", data: { type: "FeatureCollection", features: [] } };
}

export function selectedBuildingLayer({ selectedColor, minZoom }) {
  return {
    id: "buildings-selected",
    type: "fill-extrusion",
    source: "selected-building",
    minzoom: minZoom,
    paint: {
      "fill-extrusion-color": selectedColor,
      "fill-extrusion-height": ["+", HEIGHT, 0.4],
      "fill-extrusion-base": BASE,
      "fill-extrusion-opacity": 0.95,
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

function polygonsOverlap(a, b) {
  return a[0].some((vertex) => polygonContains(b, vertex)) || b[0].some((vertex) => polygonContains(a, vertex));
}

function samePiece(a, b) {
  return a.id === b.id && polygonsOverlap(a.polygon, b.polygon);
}

function stacked(a, b) {
  return polygonContains(b.polygon, centroid(a.polygon[0])) || polygonContains(a.polygon, centroid(b.polygon[0]));
}

export function allPolygons(features) {
  return features.flatMap((feature) => polygons(feature.geometry));
}

export function selectedPolygons(features, seed, point) {
  const first = pickPolygon(seed.geometry, point);
  if (!first) return [];
  const pool = features.flatMap((feature) =>
    polygons(feature.geometry).map((polygon) => ({ id: feature.id, polygon, properties: feature.properties })),
  );
  const key = (polygon) => JSON.stringify(polygon[0][0]);
  const selected = [{ id: seed.id, polygon: first, properties: seed.properties }];
  const seen = new Set([key(first)]);
  let added = true;
  while (added) {
    added = false;
    for (const candidate of pool) {
      if (seen.has(key(candidate.polygon))) continue;
      if (selected.some((part) => samePiece(candidate, part) || stacked(candidate, part))) {
        seen.add(key(candidate.polygon));
        selected.push(candidate);
        added = true;
      }
    }
  }
  return selected;
}

function pushOut(ring, metres) {
  const lon0 = ring.reduce((sum, [lon]) => sum + lon, 0) / ring.length;
  const lat0 = ring.reduce((sum, [, lat]) => sum + lat, 0) / ring.length;
  const kx = metresPerDegreeLon(lat0);
  return ring.map(([lon, lat]) => {
    const dx = (lon - lon0) * kx;
    const dy = (lat - lat0) * METRES_PER_DEGREE_LAT;
    const length = Math.hypot(dx, dy) || 1;
    const scale = 1 + metres / length;
    return [lon0 + (dx * scale) / kx, lat0 + (dy * scale) / METRES_PER_DEGREE_LAT];
  });
}

export function highlightFeature({ polygon, properties }, metres = 0.3) {
  return {
    type: "Feature",
    geometry: { type: "Polygon", coordinates: polygon.map((ring) => pushOut(ring, metres)) },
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
