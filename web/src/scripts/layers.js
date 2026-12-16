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

function vertices(geometry) {
  return polygons(geometry).flatMap(([outer]) => outer);
}

function overlaps(a, b) {
  return vertices(a).some((point) => containsPoint(b, point)) || vertices(b).some((point) => containsPoint(a, point));
}

export function connectedParts(features, seed) {
  const key = (feature) => JSON.stringify(vertices(feature.geometry)[0]);
  const selected = [seed];
  const seen = new Set([key(seed)]);
  const candidates = features.filter((feature) => feature.id === seed.id);
  let added = true;
  while (added) {
    added = false;
    for (const feature of candidates) {
      if (seen.has(key(feature))) continue;
      if (selected.some((part) => overlaps(feature.geometry, part.geometry))) {
        seen.add(key(feature));
        selected.push(feature);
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

export function highlightFeature(feature, metres = 0.3) {
  const grow = (polygon) => polygon.map((ring) => pushOut(ring, metres));
  return {
    type: "Feature",
    geometry: { type: "MultiPolygon", coordinates: polygons(feature.geometry).map(grow) },
    properties: {
      render_height: feature.properties?.render_height ?? 0,
      render_min_height: feature.properties?.render_min_height ?? 0,
    },
  };
}

export function pinsSource({ url, clusterMaxZoom, clusterRadius }) {
  return {
    type: "geojson",
    data: url,
    cluster: true,
    clusterMaxZoom,
    clusterRadius,
    promoteId: "id",
  };
}

export function pinLayers({ color, outline, font }) {
  const isCluster = ["has", "point_count"];
  return [
    {
      id: "pins-clusters",
      type: "circle",
      source: "pins",
      filter: isCluster,
      paint: {
        "circle-color": color,
        "circle-opacity": 0.85,
        "circle-radius": ["step", ["get", "point_count"], 14, 25, 18, 100, 24],
        "circle-stroke-color": outline,
        "circle-stroke-width": 2,
      },
    },
    {
      id: "pins-cluster-count",
      type: "symbol",
      source: "pins",
      filter: isCluster,
      layout: {
        "text-field": ["get", "point_count_abbreviated"],
        "text-font": [font],
        "text-size": 12,
        "text-allow-overlap": true,
      },
      paint: { "text-color": outline },
    },
    {
      id: "pins-points",
      type: "circle",
      source: "pins",
      filter: ["!", isCluster],
      paint: {
        "circle-color": color,
        "circle-radius": 5,
        "circle-stroke-color": outline,
        "circle-stroke-width": 1.5,
      },
    },
  ];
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

export function buildingAt(features, point) {
  return features.find((feature) => containsPoint(feature.geometry, point));
}

export function emptyImage() {
  return { width: 1, height: 1, data: new Uint8Array(4) };
}
