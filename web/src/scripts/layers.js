export function labelLayerId(layers) {
  const lastShapeIndex = layers.findLastIndex((layer) => layer.type !== "symbol");
  return layers.slice(lastShapeIndex + 1).find((layer) => layer.type === "symbol")?.id;
}

export function buildingLayer({ source, sourceLayer, color, selectedColor, opacity, minZoom }) {
  return {
    id: "buildings-3d",
    type: "fill-extrusion",
    source,
    "source-layer": sourceLayer,
    minzoom: minZoom,
    paint: {
      "fill-extrusion-color": ["case", ["boolean", ["feature-state", "selected"], false], selectedColor, color],
      "fill-extrusion-height": ["coalesce", ["get", "render_height"], 0],
      "fill-extrusion-base": ["coalesce", ["get", "render_min_height"], 0],
      "fill-extrusion-opacity": opacity,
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

export function buildingIdAt(features, point) {
  return features.find((feature) => containsPoint(feature.geometry, point))?.id;
}

export function emptyImage() {
  return { width: 1, height: 1, data: new Uint8Array(4) };
}
