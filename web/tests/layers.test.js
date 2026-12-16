import { describe, expect, it } from "vitest";
import { mapConfig } from "../src/config/map.js";
import {
  allPolygons,
  buildingLayer,
  containsPoint,
  emptyImage,
  highlightFeature,
  labelLayerId,
  pickPolygon,
  selectedBuildingLayer,
  selectedBuildingSource,
  selectedPolygons,
} from "../src/scripts/layers.js";

const square = (x0, y0, size) => [
  [x0, y0],
  [x0 + size, y0],
  [x0 + size, y0 + size],
  [x0, y0 + size],
  [x0, y0],
];

describe("labelLayerId", () => {
  it("returns the first label above every shape layer so roads never paint over buildings", () => {
    const layers = [
      { id: "background", type: "background" },
      { id: "water", type: "fill" },
      { id: "water_name", type: "symbol" },
      { id: "road", type: "line" },
      { id: "place_label", type: "symbol" },
      { id: "road_label", type: "symbol" },
    ];
    expect(labelLayerId(layers)).toBe("place_label");
  });

  it("returns undefined when the style has no labels on top", () => {
    expect(labelLayerId([{ id: "water", type: "fill" }, { id: "road", type: "line" }])).toBeUndefined();
  });
});

describe("buildingLayer", () => {
  const layer = buildingLayer(mapConfig.buildings);

  it("extrudes OpenMapTiles buildings", () => {
    expect(layer.type).toBe("fill-extrusion");
    expect(layer.source).toBe("openmaptiles");
    expect(layer["source-layer"]).toBe("building");
  });

  it("uses render heights with a zero fallback", () => {
    expect(layer.paint["fill-extrusion-height"]).toEqual(["coalesce", ["get", "render_height"], 0]);
    expect(layer.paint["fill-extrusion-base"]).toEqual(["coalesce", ["get", "render_min_height"], 0]);
  });

  it("uses the configured opacity", () => {
    expect(layer.paint["fill-extrusion-opacity"]).toBe(mapConfig.buildings.opacity);
  });

  it("paints every building in the base colour", () => {
    expect(layer.paint["fill-extrusion-color"]).toBe(mapConfig.buildings.color);
  });
});

describe("selectedBuildingLayer", () => {
  const layer = selectedBuildingLayer(mapConfig.buildings);

  it("extrudes the selected footprint in blue from its own GeoJSON source", () => {
    expect(layer.source).toBe("selected-building");
    expect(layer.paint["fill-extrusion-color"]).toBe(mapConfig.buildings.selectedColor);
    expect(layer.paint["fill-extrusion-height"]).toEqual(["+", ["coalesce", ["get", "render_height"], 0], 0.4]);
  });

  it("starts with an empty selection", () => {
    expect(selectedBuildingSource().data.features).toEqual([]);
  });
});

describe("containsPoint", () => {
  const polygon = { type: "Polygon", coordinates: [square(0, 0, 10)] };

  it("finds points inside a polygon", () => {
    expect(containsPoint(polygon, [5, 5])).toBe(true);
    expect(containsPoint(polygon, [15, 5])).toBe(false);
  });

  it("excludes points inside a hole", () => {
    const courtyard = { type: "Polygon", coordinates: [square(0, 0, 10), square(4, 4, 2)] };
    expect(containsPoint(courtyard, [5, 5])).toBe(false);
    expect(containsPoint(courtyard, [1, 1])).toBe(true);
  });

  it("handles multipolygons and ignores other geometry types", () => {
    const parts = { type: "MultiPolygon", coordinates: [[square(0, 0, 1)], [square(5, 5, 1)]] };
    expect(containsPoint(parts, [5.5, 5.5])).toBe(true);
    expect(containsPoint({ type: "Point", coordinates: [0, 0] }, [0, 0])).toBe(false);
  });
});

describe("pickPolygon", () => {
  const merged = { type: "MultiPolygon", coordinates: [[square(0, 0, 1)], [square(3, 0, 1)], [square(6, 0, 1)]] };

  it("picks only the building under the click from a merged multipolygon", () => {
    expect(pickPolygon(merged, [3.5, 0.5])).toEqual([square(3, 0, 1)]);
  });

  it("falls back to the nearest building when the click misses every footprint", () => {
    expect(pickPolygon(merged, [5.9, 0.5])).toEqual([square(6, 0, 1)]);
  });
});

describe("selectedPolygons", () => {
  const feature = (id, ...polygons) => ({
    id,
    geometry: { type: "MultiPolygon", coordinates: polygons.map((ring) => [ring]) },
    properties: { render_height: 5, render_min_height: 0 },
  });

  it("selects one building out of a tile-wide merged feature", () => {
    const seed = feature(1, square(0, 0, 1), square(3, 0, 1), square(6, 0, 1));
    const parts = selectedPolygons([seed], seed, [3.5, 0.5]);
    expect(parts.map((part) => part.polygon)).toEqual([[square(3, 0, 1)]]);
  });

  it("adds the same building's piece from the neighbouring tile but not its neighbours", () => {
    const seed = feature(1, square(0, 0, 2), square(10, 0, 1));
    const nextTile = feature(1, square(1.5, 0, 2), square(4, 0, 1));
    const other = feature(2, square(0, 2.5, 1));
    const parts = selectedPolygons([seed, nextTile, other], seed, [1, 1]);
    expect(parts.map((part) => part.polygon)).toEqual([[square(0, 0, 2)], [square(1.5, 0, 2)]]);
  });

  it("selects every part of a building drawn as a podium with towers", () => {
    const podium = feature(10, square(0, 0, 10));
    const tower = feature(11, square(1, 1, 2));
    const secondTower = feature(12, square(6, 6, 2));
    const nextDoor = feature(13, square(10, 0, 5));
    const parts = selectedPolygons([podium, tower, secondTower, nextDoor], tower, [2, 2]);
    expect(parts.map((part) => part.id).sort()).toEqual([10, 11, 12]);
  });
});

describe("allPolygons", () => {
  it("flattens polygons and multipolygons into single footprints", () => {
    const features = [
      { geometry: { type: "Polygon", coordinates: [square(0, 0, 1)] } },
      { geometry: { type: "MultiPolygon", coordinates: [[square(2, 0, 1)], [square(4, 0, 1)]] } },
    ];
    expect(allPolygons(features)).toHaveLength(3);
  });
});

describe("highlightFeature", () => {
  const highlight = highlightFeature({
    polygon: [square(174.765, -36.848, 0.0002)],
    properties: { render_height: 42, render_min_height: 0, extra: "dropped" },
  });

  it("grows the footprint slightly so blue walls sit in front of grey ones", () => {
    const [outer] = highlight.geometry.coordinates;
    expect(outer[0][0]).toBeLessThan(174.765);
    expect(outer[0][1]).toBeLessThan(-36.848);
    expect(outer[2][0]).toBeGreaterThan(174.7652);
  });

  it("returns plain GeoJSON the map worker can copy", () => {
    expect(highlight.geometry.type).toBe("Polygon");
    expect(highlight.properties).toEqual({ render_height: 42, render_min_height: 0 });
    expect(() => structuredClone(highlight)).not.toThrow();
  });
});

describe("emptyImage", () => {
  it("is a transparent 1x1 RGBA image for sprites missing from the style", () => {
    const image = emptyImage();
    expect([image.width, image.height]).toEqual([1, 1]);
    expect(Array.from(image.data)).toEqual([0, 0, 0, 0]);
  });
});

describe("mapConfig", () => {
  it("opens on Auckland CBD", () => {
    const [lon, lat] = mapConfig.center;
    expect(lon).toBeCloseTo(174.765, 2);
    expect(lat).toBeCloseTo(-36.848, 2);
  });
});
