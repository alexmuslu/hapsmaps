import { describe, expect, it } from "vitest";
import { mapConfig } from "../src/config/map.js";
import {
  buildingAt,
  buildingLayer,
  buildingParts,
  containsPoint,
  emptyImage,
  labelLayerId,
  pinLayers,
  pinsSource,
  selectedBuildingLayer,
  selectedBuildingSource,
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
    expect(layer.paint["fill-extrusion-height"]).toEqual(["coalesce", ["get", "render_height"], 0]);
  });

  it("starts with an empty selection", () => {
    expect(selectedBuildingSource().data.features).toEqual([]);
  });
});

describe("pinsSource", () => {
  it("clusters pins and promotes the Overture id for feature state", () => {
    const source = pinsSource(mapConfig.pins);
    expect(source).toMatchObject({ type: "geojson", cluster: true, promoteId: "id" });
    expect(source.data).toBe(mapConfig.pins.url);
  });
});

describe("pinLayers", () => {
  const layers = pinLayers(mapConfig.pins);

  it("draws clusters, cluster counts and single pins", () => {
    expect(layers.map((layer) => layer.id)).toEqual(["pins-clusters", "pins-cluster-count", "pins-points"]);
  });

  it("splits clustered and single pins with complementary filters", () => {
    expect(layers[0].filter).toEqual(["has", "point_count"]);
    expect(layers[2].filter).toEqual(["!", ["has", "point_count"]]);
  });

  it("uses a font the style serves", () => {
    expect(layers[1].layout["text-font"]).toEqual(["Noto Sans Regular"]);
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

describe("buildingAt", () => {
  it("returns the building footprint under a pin", () => {
    const features = [
      { id: 1, geometry: { type: "Polygon", coordinates: [square(0, 0, 1)] } },
      { id: 2, geometry: { type: "Polygon", coordinates: [square(2, 2, 1)] } },
    ];
    expect(buildingAt(features, [2.5, 2.5]).id).toBe(2);
    expect(buildingAt(features, [9, 9])).toBeUndefined();
  });
});

describe("buildingParts", () => {
  const cbd = [174.765, -36.848];
  const part = (id, lon, lat, height = 30) => ({
    id,
    geometry: { type: "Polygon", coordinates: [square(lon, lat, 0.0002)] },
    properties: { render_height: height, render_min_height: 0 },
  });

  it("keeps tile pieces of the clicked building and drops far buildings that share its id", () => {
    const features = [part(7, 174.765, -36.848), part(7, 174.7652, -36.848), part(7, 174.78, -36.86), part(8, 174.765, -36.848)];
    const parts = buildingParts(features, 7, cbd);
    expect(parts).toHaveLength(2);
    expect(parts.every((feature) => feature.type === "Feature" && feature.properties.render_height === 30)).toBe(true);
  });

  it("keeps a large footprint that contains the click even when its corners are far away", () => {
    const mall = { id: 9, geometry: { type: "Polygon", coordinates: [square(174.76, -36.852, 0.01)] }, properties: {} };
    expect(buildingParts([mall], 9, cbd)).toHaveLength(1);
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
