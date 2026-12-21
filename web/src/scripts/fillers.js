import { patternByHeight } from "./skin.js";
import { containsPoint, interiorPoint } from "./layers.js";

const GROUND_METRES = 0.5;
const isHidden = (properties) => properties?.hide_3d === true || properties?.hide_3d === "true";
const polygonsOf = (geometry) =>
  geometry.type === "Polygon" ? [geometry.coordinates] : geometry.type === "MultiPolygon" ? geometry.coordinates : [];

const baseOf = (part) => part.properties?.render_min_height ?? 0;

function groundCover(parts) {
  let covered = 0;
  for (const part of [...parts].sort((a, b) => baseOf(a) - baseOf(b))) {
    if (baseOf(part) > covered + GROUND_METRES) break;
    covered = Math.max(covered, part.properties?.render_height ?? 0);
  }
  return covered;
}

export function fillerSource() {
  return { type: "geojson", data: { type: "FeatureCollection", features: [] } };
}

export function fillerLayer({ color, opacity, minZoom, glassMinHeight }) {
  return {
    id: "buildings-filler",
    type: "fill-extrusion",
    source: "building-fillers",
    minzoom: minZoom,
    paint: {
      "fill-extrusion-color": color,
      "fill-extrusion-pattern": patternByHeight(["get", "render_height"], glassMinHeight),
      "fill-extrusion-height": ["get", "render_height"],
      "fill-extrusion-base": ["get", "render_min_height"],
      "fill-extrusion-opacity": opacity,
    },
  };
}

export function fillerFeatures(features) {
  const outlines = [];
  const parts = [];
  for (const feature of features) {
    for (const polygon of polygonsOf(feature.geometry)) {
      (isHidden(feature.properties) ? outlines : parts).push({ polygon, properties: feature.properties });
    }
  }
  const seen = new Set();
  return outlines.flatMap(({ polygon, properties }) => {
    const key = JSON.stringify(polygon[0]);
    if (seen.has(key)) return [];
    seen.add(key);
    const geometry = { type: "Polygon", coordinates: polygon };
    const inside = parts.filter((part) => containsPoint(geometry, interiorPoint(part.polygon)));
    if (inside.length === 0) return [];
    const covered = groundCover(inside);
    const floating = inside.map(baseOf).filter((base) => base > covered + GROUND_METRES);
    if (floating.length === 0) return [];
    const height = Math.min(Math.min(...floating), properties?.render_height ?? Infinity);
    if (height <= covered + GROUND_METRES) return [];
    return [{ type: "Feature", geometry, properties: { render_height: height, render_min_height: covered } }];
  });
}

export function fillersUnder(fillers, parts) {
  return fillers.filter((filler) => parts.some((part) => containsPoint(filler.geometry, interiorPoint(part.polygon))));
}

export function partInside(features, filler) {
  for (const feature of features) {
    if (isHidden(feature.properties)) continue;
    for (const polygon of polygonsOf(feature.geometry)) {
      const point = interiorPoint(polygon);
      if (containsPoint(filler.geometry, point)) return { seed: feature, point };
    }
  }
  return undefined;
}

export function bindFillers(map, { source, sourceLayer }) {
  let current = [];
  let drawn = "";
  map.on("idle", () => {
    current = fillerFeatures(map.querySourceFeatures(source, { sourceLayer }));
    const signature = current.map((filler) => JSON.stringify(filler.geometry.coordinates[0])).sort().join("|");
    if (signature === drawn) return;
    drawn = signature;
    map.getSource("building-fillers").setData({ type: "FeatureCollection", features: current });
  });
  return { current: () => current };
}
