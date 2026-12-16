import { describe, expect, it } from "vitest";
import { mapConfig } from "../src/config/map.js";
import {
  buildingAt,
  buildingLayer,
  connectedParts,
  containsPoint,
  emptyImage,
  highlightFeature,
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
    expect(layer.paint["fill-extrusion-height"]).toEqual(["+", ["coalesce", ["get", "render_height"], 0], 0.4]);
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

describe("connectedParts", () => {
  const piece = (id, x0, size = 1) => ({ id, geometry: { type: "Polygon", coordinates: [square(x0, 0, size)] } });

  it("joins overlapping tile pieces of the clicked building", () => {
    const seed = piece(7, 0, 2);
    const features = [seed, piece(7, 1.5, 2), piece(7, 3, 2)];
    expect(connectedParts(features, seed)).toHaveLength(3);
  });

  it("ignores neighbours and far buildings that only share the id", () => {
    const seed = piece(7, 0);
    const features = [seed, piece(7, 1.2), piece(7, 50), piece(8, 0.5)];
    expect(connectedParts(features, seed)).toEqual([seed]);
  });
});

describe("highlightFeature", () => {
  const building = {
    id: 3,
    geometry: { type: "Polygon", coordinates: [square(174.765, -36.848, 0.0002)] },
    properties: { render_height: 42, render_min_height: 0, extra: "dropped" },
  };
  const highlight = highlightFeature(building);

  it("grows the footprint slightly so blue walls sit in front of grey ones", () => {
    const [[outer]] = highlight.geometry.coordinates;
    expect(outer[0][0]).toBeLessThan(174.765);
    expect(outer[0][1]).toBeLessThan(-36.848);
    expect(outer[2][0]).toBeGreaterThan(174.7652);
  });

  it("returns plain GeoJSON the map worker can copy", () => {
    expect(highlight.geometry.type).toBe("MultiPolygon");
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
