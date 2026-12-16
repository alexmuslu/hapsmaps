export function labelLayerId(layers) {
  const lastShapeIndex = layers.findLastIndex((layer) => layer.type !== "symbol");
  return layers.slice(lastShapeIndex + 1).find((layer) => layer.type === "symbol")?.id;
}

const HEIGHT = ["coalesce", ["get", "render_height"], 0];
const BASE = ["coalesce", ["get", "render_min_height"], 0];

export const VISIBLE_BUILDINGS = ["!", ["to-boolean", ["get", "hide_3d"]]];

export function buildingLayer({ source, sourceLayer, color, opacity, minZoom }) {
  return {
    id: "buildings-3d",
    type: "fill-extrusion",
    source,
    "source-layer": sourceLayer,
    minzoom: minZoom,
    filter: VISIBLE_BUILDINGS,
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

const isHidden = (properties) => properties?.hide_3d === true || properties?.hide_3d === "true";
const key = (polygon) => JSON.stringify(polygon[0][0]);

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

function sitsOn(candidate, part) {
  return (candidate.properties?.render_min_height ?? 0) > 0 && polygonContains(part.polygon, centroid(candidate.polygon[0]));
}

export function selectBuilding(features, seed, point) {
  const first = pickPolygon(seed.geometry, point);
  if (!first) return { parts: [], footprints: [] };
  const all = pieces(features);
  const visible = all.filter((piece) => !piece.hidden);
  const start = visible.find((piece) => key(piece.polygon) === key(first)) ?? { id: seed.id, polygon: first, properties: seed.properties };

  const outline = all.find((piece) => piece.hidden && polygonContains(piece.polygon, centroid(first[0])));
  if (outline) {
    const outlines = all.filter((piece) => piece.hidden && piece.id === outline.id);
    const inside = (piece) => outlines.some((o) => polygonContains(o.polygon, centroid(piece.polygon[0])));
    const parts = visible.filter(inside);
    return {
      parts: parts.some((part) => key(part.polygon) === key(first)) ? parts : [start, ...parts],
      footprints: outlines.map((o) => o.polygon),
    };
  }

  const selected = [start];
  const seen = new Set([key(first)]);
  let added = true;
  while (added) {
    added = false;
    for (const candidate of visible) {
      if (seen.has(key(candidate.polygon))) continue;
      const joins = selected.some(
        (part) => (candidate.id === part.id && polygonsOverlap(candidate.polygon, part.polygon)) || sitsOn(candidate, part),
      );
      if (joins) {
        seen.add(key(candidate.polygon));
        selected.push(candidate);
        added = true;
      }
    }
  }
  return { parts: selected, footprints: selected.map((part) => part.polygon) };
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
