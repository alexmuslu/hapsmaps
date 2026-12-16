export function labelLayerId(layers) {
  const lastShapeIndex = layers.findLastIndex((layer) => layer.type !== "symbol");
  return layers.slice(lastShapeIndex + 1).find((layer) => layer.type === "symbol")?.id;
}

export function buildingLayer({ source, sourceLayer, color, opacity, minZoom }) {
  return {
    id: "buildings-3d",
    type: "fill-extrusion",
    source,
    "source-layer": sourceLayer,
    minzoom: minZoom,
    paint: {
      "fill-extrusion-color": color,
      "fill-extrusion-height": ["coalesce", ["get", "render_height"], 0],
      "fill-extrusion-base": ["coalesce", ["get", "render_min_height"], 0],
      "fill-extrusion-opacity": opacity,
    },
  };
}

export function emptyImage() {
  return { width: 1, height: 1, data: new Uint8Array(4) };
}
