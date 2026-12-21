import { describe, expect, it } from "vitest";
import { mapConfig } from "../src/config/map.js";
import {
  allPolygons,
  buildingLayer,
  capLayers,
  containsPoint,
  emptyImage,
  hideStyleBuildings,
  highlightFeature,
  interiorPoint,
  labelLayerId,
  pickPolygon,
  rayPolygon,
  selectedBuildingLayer,
  selectedBuildingSource,
  selectBuilding,
  shopLayer,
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

  it("extrudes our own building footprints", () => {
    expect(layer.type).toBe("fill-extrusion");
    expect(layer.source).toBe("haps-buildings");
    expect(layer["source-layer"]).toBeUndefined();
  });

  it("uses render heights with a zero fallback and starts above the shop row", () => {
    expect(layer.paint["fill-extrusion-height"]).toEqual(["coalesce", ["get", "render_height"], 0]);
    expect(layer.paint["fill-extrusion-base"]).toEqual(["max", ["coalesce", ["get", "render_min_height"], 0], mapConfig.buildings.shopHeight]);
  });

  it("uses the configured opacity", () => {
    expect(layer.paint["fill-extrusion-opacity"]).toBe(mapConfig.buildings.opacity);
  });

  it("dresses buildings in concrete below the glass height and in glass from it up", () => {
    expect(layer.paint["fill-extrusion-color"]).toBe(mapConfig.buildings.color);
    expect(layer.paint["fill-extrusion-pattern"]).toEqual(["case", [">=", ["coalesce", ["get", "render_height"], 0], mapConfig.buildings.glassMinHeight], "building-glass", "building-concrete"]);
  });

  it("hides outlines whose building parts are drawn instead", () => {
    expect(layer.filter[1]).toEqual(["!", ["to-boolean", ["get", "hide_3d"]]]);
  });
});

describe("shopLayer", () => {
  const layer = shopLayer({ ...mapConfig.buildings, shopHeight: 12 });

  it("draws the bottom metres of every building as a shop row", () => {
    expect(layer.id).toBe("buildings-shop");
    expect(layer.paint["fill-extrusion-pattern"]).toBe("building-shop");
    expect(layer.paint["fill-extrusion-height"]).toEqual(["min", ["coalesce", ["get", "render_height"], 0], 12]);
    expect(layer.filter[2]).toEqual(["<", ["coalesce", ["get", "render_min_height"], 0], 12]);
  });
});

describe("hideStyleBuildings", () => {
  it("lists the base style's own building layers", () => {
    expect(hideStyleBuildings([{ id: "building", "source-layer": "building" }, { id: "road", "source-layer": "transportation" }])).toEqual(["building"]);
  });
});

describe("capLayers", () => {
  const b = mapConfig.buildings;
  const [rim, roof] = capLayers({ ...b, prefix: "buildings" });

  it("puts a light rim and a dark roof on top of each building", () => {
    expect(rim.id).toBe("buildings-rim");
    expect(rim.paint["fill-extrusion-color"]).toBe(b.rimColor);
    expect(rim.paint["fill-extrusion-base"]).toEqual(["+", ["coalesce", ["get", "render_height"], 0], 0]);
    expect(roof.paint["fill-extrusion-color"]).toBe(b.roofColor);
    expect(roof.paint["fill-extrusion-height"]).toEqual(["+", ["coalesce", ["get", "render_height"], 0], b.rimHeight + b.roofThickness]);
  });

  it("keeps coloured buildings above the caps so their roofs stay coloured", () => {
    expect(b.filteredLift).toBeGreaterThan(b.rimHeight + b.roofThickness);
    expect(b.selectedLift).toBeGreaterThan(b.filteredLift);
  });

  it("drops the source layer for GeoJSON sources", () => {
    expect(capLayers({ ...b, prefix: "x", source: "building-fillers", sourceLayer: null })[0]["source-layer"]).toBeUndefined();
  });
});

describe("selectedBuildingLayer", () => {
  const layer = selectedBuildingLayer(mapConfig.buildings);

  it("extrudes the selected footprint in its group colour from its own GeoJSON source", () => {
    expect(layer.source).toBe("selected-building");
    expect(layer.paint["fill-extrusion-color"]).toEqual(["coalesce", ["get", "color"], mapConfig.buildings.selectedColor]);
    expect(layer.paint["fill-extrusion-height"]).toEqual(["+", ["coalesce", ["get", "render_height"], 0], mapConfig.buildings.selectedLift]);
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

describe("selectBuilding", () => {
  const feature = (id, polygons, properties = {}) => ({
    id,
    geometry: { type: "MultiPolygon", coordinates: polygons.map((ring) => [ring]) },
    properties: { render_height: 5, render_min_height: 0, ...properties },
  });
  const ids = (result) => result.parts.map((part) => part.id).sort((a, b) => a - b);
  const small = (x, y, size) => square(174.76 + x * 1e-5, -36.85 + y * 1e-5, size * 1e-5);
  const at = (x, y) => [174.76 + x * 1e-5, -36.85 + y * 1e-5];

  it("selects one building out of a tile-wide merged feature", () => {
    const seed = feature(1, [square(0, 0, 1), square(3, 0, 1), square(6, 0, 1)]);
    const { parts } = selectBuilding([seed], seed, [3.5, 0.5]);
    expect(parts.map((part) => part.polygon)).toEqual([[square(3, 0, 1)]]);
  });

  it("adds the same building's piece from the neighbouring tile but not its neighbours", () => {
    const seed = feature(1, [square(0, 0, 2), square(10, 0, 1)]);
    const nextTile = feature(1, [square(1.5, 0, 2), square(4, 0, 1)]);
    const other = feature(2, [square(0, 2.5, 1)]);
    const { parts } = selectBuilding([seed, nextTile, other], seed, [1, 1]);
    expect(parts.map((part) => part.polygon)).toEqual([[square(0, 0, 2)], [square(1.5, 0, 2)]]);
  });

  it("selects every part inside the hidden outline, whichever part is clicked", () => {
    const outline = feature(100, [small(0, 0, 10)], { hide_3d: true });
    const podium = feature(10, [small(0, 0, 10)], { render_height: 10 });
    const tower = feature(11, [small(1, 1, 3)], { render_height: 180 });
    const crown = feature(12, [small(1.5, 1.5, 1)], { render_height: 185 });
    const nextDoor = feature(13, [small(10, 0, 5)], { render_height: 117 });
    const features = [outline, podium, tower, crown, nextDoor];
    const fromPodium = selectBuilding(features, podium, at(8, 8));
    const fromCrown = selectBuilding(features, crown, at(2, 2));
    expect(ids(fromPodium)).toEqual([10, 11, 12]);
    expect(ids(fromCrown)).toEqual([10, 11, 12]);
    expect(fromPodium.footprints).toEqual([[small(0, 0, 10)]]);
  });

  it("adds the other tile pieces of a building even where they stick out of the outline", () => {
    const outline = feature(100, [small(0, 0, 6)], { hide_3d: true });
    const westTile = feature(10, [small(1, 1, 4)], { render_height: 33 });
    const eastTile = feature(10, [small(4.5, 1, 4)], { render_height: 33 });
    const { parts } = selectBuilding([outline, westTile, eastTile], westTile, at(2, 2));
    expect(parts).toHaveLength(2);
  });

  it("keeps a different building's outline that shares the same id out", () => {
    const outlines = feature(100, [small(0, 0, 4), small(20, 0, 4)], { hide_3d: true });
    const tower = feature(10, [small(1, 1, 2)], { render_height: 56 });
    const farAway = feature(11, [small(21, 1, 2)], { render_height: 60 });
    const result = selectBuilding([outlines, tower, farAway], tower, at(2, 2));
    expect(ids(result)).toEqual([10]);
    expect(result.footprints).toEqual([[small(0, 0, 4)]]);
  });

  it("ignores a block-sized outline so a whole complex is not selected at once", () => {
    const metre = 1 / 110540;
    const big = (x, y, size) => square(174.76 + x * metre * 1.25, -36.85 + y * metre, size * metre);
    const complex = feature(100, [big(0, 0, 100)], { hide_3d: true });
    const tower = feature(10, [big(10, 10, 20)], { render_height: 180 });
    const crown = feature(11, [big(15, 15, 5)], { render_height: 200, render_min_height: 180 });
    const nextDoor = feature(12, [big(60, 60, 20)], { render_height: 81 });
    const result = selectBuilding([complex, tower, crown, nextDoor], tower, [174.76 + 12 * metre * 1.25, -36.85 + 12 * metre]);
    expect(ids(result)).toEqual([10, 11]);
  });

  it("tells apart neighbours whose outlines start at the same corner", () => {
    const tower = feature(60, [[[2, 0], [2, 2], [0, 2], [0, 0], [2, 0]]], { render_height: 115 });
    const shop = feature(61, [[[2, 0], [3, 0], [3, 1], [2, 1], [2, 0]]], { render_height: 8 });
    const { parts } = selectBuilding([shop, tower], tower, [1, 1]);
    expect(ids({ parts })).toEqual([60]);
  });

  it("adds roof parts and towers standing inside a building", () => {
    const body = feature(20, [square(0, 0, 4)], { render_height: 30 });
    const roof = feature(21, [square(1, 1, 1)], { render_height: 34, render_min_height: 30 });
    const tower = feature(22, [square(2.5, 2.5, 1)], { render_height: 90 });
    const { parts } = selectBuilding([body, roof, tower], body, [0.5, 0.5]);
    expect(ids({ parts })).toEqual([20, 21, 22]);
  });

  it("joins side-by-side parts bridged by a roof that rests on both", () => {
    const west = feature(30, [square(0, 0, 2)], { render_height: 116 });
    const east = feature(31, [square(2, 0, 2)], { render_height: 108 });
    const crown = feature(32, [square(1, 0.5, 2)], { render_height: 120, render_min_height: 108 });
    const { parts } = selectBuilding([west, east, crown], west, [0.5, 0.5]);
    expect(ids({ parts })).toEqual([30, 31, 32]);
  });

  it("keeps a neighbour that only shares a wall or a corner out", () => {
    const body = feature(40, [square(0, 0, 2)], { render_height: 30 });
    const wallNeighbour = feature(41, [square(2, 0, 2)], { render_height: 60 });
    const roof = feature(42, [square(1, 1, 1)], { render_height: 34, render_min_height: 30 });
    const cornerNeighbour = feature(43, [square(2, 2, 1)], { render_height: 90 });
    const { parts } = selectBuilding([body, wallNeighbour, roof, cornerNeighbour], body, [0.5, 0.5]);
    expect(ids({ parts })).toEqual([40, 42]);
  });
});

describe("interiorPoint", () => {
  it("returns a point inside an L-shaped polygon whose centroid is outside", () => {
    const l = [[[0, 0], [10, 0], [10, 1], [1, 1], [1, 10], [0, 10], [0, 0]]];
    const point = interiorPoint(l);
    expect(containsPoint({ type: "Polygon", coordinates: l }, point)).toBe(true);
  });
});

describe("rayPolygon", () => {
  const lon0 = 174.765;
  const lat0 = -36.848;
  const metre = 1 / 110540;
  const block = (northMetres) => [
    [lon0, lat0 + northMetres * metre],
    [lon0 + 0.0002, lat0 + northMetres * metre],
    [lon0 + 0.0002, lat0 + (northMetres + 10) * metre],
    [lon0, lat0 + (northMetres + 10) * metre],
    [lon0, lat0 + northMetres * metre],
  ];
  const merged = { type: "MultiPolygon", coordinates: [[block(0)], [block(40)]] };

  it("finds the facade the camera ray hits instead of the ground behind it", () => {
    const groundBehind = [lon0 + 0.0001, lat0 + 15 * metre];
    const camera = [lon0 + 0.0001, lat0 - 300 * metre, 600];
    const hit = rayPolygon(merged, { render_height: 30, render_min_height: 0 }, groundBehind, camera);
    expect(hit).toEqual([block(0)]);
  });

  it("hits the roof when the ray comes down onto it", () => {
    const groundBehind = [lon0 + 0.0001, lat0 + 52 * metre];
    const camera = [lon0 + 0.0001, lat0 + 52 * metre - 300 * metre, 600];
    const hit = rayPolygon(merged, { render_height: 30, render_min_height: 0 }, groundBehind, camera);
    expect(hit).toEqual([block(40)]);
  });

  it("leaves clicks without a camera to the ground point", () => {
    expect(rayPolygon(merged, { render_height: 30 }, [lon0, lat0], undefined)).toBeUndefined();
  });
});

describe("allPolygons", () => {
  it("flattens visible polygons and multipolygons into single footprints", () => {
    const features = [
      { geometry: { type: "Polygon", coordinates: [square(0, 0, 1)] }, properties: {} },
      { geometry: { type: "MultiPolygon", coordinates: [[square(2, 0, 1)], [square(4, 0, 1)]] }, properties: {} },
      { geometry: { type: "Polygon", coordinates: [square(9, 0, 1)] }, properties: { hide_3d: true } },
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

  it("pushes every wall of a concave building outwards, including the inner corner", () => {
    const metre = 1 / 110540;
    const lShape = [[0, 0], [20, 0], [20, 5], [5, 5], [5, 20], [0, 20], [0, 0]].map(([x, y]) => [
      174.765 + (x * metre) / 0.8,
      -36.848 + y * metre,
    ]);
    const grown = highlightFeature({ polygon: [lShape], properties: {} }).geometry;
    for (const vertex of lShape.slice(0, -1)) expect(containsPoint(grown, vertex)).toBe(true);
    const reversed = highlightFeature({ polygon: [[...lShape].reverse()], properties: {} }).geometry;
    for (const vertex of lShape.slice(0, -1)) expect(containsPoint(reversed, vertex)).toBe(true);
  });

  it("makes courtyards smaller so their walls also move away from the grey ones", () => {
    const metre = 1 / 110540;
    const box = (x0, y0, size) => square(174.765 + (x0 * metre) / 0.8, -36.848 + y0 * metre, size * metre);
    const grown = highlightFeature({ polygon: [box(0, 0, 30), box(10, 10, 10)], properties: {} }).geometry;
    const [, courtyard] = grown.coordinates;
    const middleOfOldWall = [174.765 + (10 * metre) / 0.8, -36.848 + 15 * metre];
    expect(containsPoint({ type: "Polygon", coordinates: [courtyard] }, middleOfOldWall)).toBe(false);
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
