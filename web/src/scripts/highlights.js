import { groupOf } from "../config/groups.js";
import { dominantGroup, matches } from "./filters.js";
import { nearbyPoints } from "./interactions.js";
import { containsPoint, highlightFeature } from "./layers.js";

const CELL = 0.002;
const isHidden = (properties) => properties?.hide_3d === true || properties?.hide_3d === "true";
const polygonsOf = (geometry) =>
  geometry.type === "Polygon" ? [geometry.coordinates] : geometry.type === "MultiPolygon" ? geometry.coordinates : [];
const cellOf = ([lng, lat]) => `${Math.floor(lng / CELL)}:${Math.floor(lat / CELL)}`;

function pieceIndex(buildings) {
  const index = new Map();
  const seen = new Set();
  for (const feature of buildings) {
    if (isHidden(feature.properties)) continue;
    for (const polygon of polygonsOf(feature.geometry)) {
      const key = JSON.stringify(polygon[0]);
      if (seen.has(key)) continue;
      seen.add(key);
      const piece = { key, polygon, properties: feature.properties, places: [] };
      const cells = new Set(polygon[0].map(cellOf));
      for (const cell of cells) {
        if (!index.has(cell)) index.set(cell, []);
        index.get(cell).push(piece);
      }
    }
  }
  return index;
}

function piecesAt(index, point) {
  for (const candidate of nearbyPoints(point)) {
    const around = [...new Set([-1, 0, 1].flatMap((dx) => [-1, 0, 1].flatMap((dy) => index.get(cellOf([candidate[0] + dx * CELL, candidate[1] + dy * CELL])) ?? [])))];
    const hits = around.filter((piece) => containsPoint({ type: "Polygon", coordinates: piece.polygon }, candidate));
    if (hits.length > 0) return hits;
  }
  return [];
}

export function filteredBuildings(buildings, places, filter) {
  const index = pieceIndex(buildings);
  const coloured = new Map();
  for (const { geometry, properties } of places) {
    if (!matches(properties, filter)) continue;
    for (const piece of piecesAt(index, geometry.coordinates)) {
      piece.places.push(properties);
      coloured.set(piece.key, piece);
    }
  }
  return [...coloured.values()].map((piece) => {
    const feature = highlightFeature(piece, 0.15);
    feature.properties.color = (dominantGroup(piece.places, filter) ?? groupOf(null)).color;
    return feature;
  });
}
