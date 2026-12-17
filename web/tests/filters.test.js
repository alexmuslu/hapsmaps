import { describe, expect, it } from "vitest";
import { GROUPS, groupOf } from "../src/config/groups.js";
import { categoryIndex, colourBands, dominantGroup, emptyFilter, isActive, matches, searchCategories } from "../src/scripts/filters.js";
import { filteredBuildings } from "../src/scripts/highlights.js";
import { heightRange, paint } from "../src/scripts/interactions.js";
import { bandSlices, mixColours } from "../src/scripts/bands.js";

const place = (group, category = "restaurant", extra = {}) => ({ group, category, ...extra });
const pin = (properties, point) => ({ type: "Feature", geometry: { type: "Point", coordinates: point }, properties });
const box = (lng, lat, size = 0.0002) => [
  [lng, lat],
  [lng + size, lat],
  [lng + size, lat + size],
  [lng, lat + size],
  [lng, lat],
];
const building = (ring, properties = {}) => ({
  geometry: { type: "Polygon", coordinates: [ring] },
  properties: { render_height: 20, render_min_height: 0, ...properties },
});

describe("groups", () => {
  it("has eight colours plus other, and unknown groups fall back to other", () => {
    expect(GROUPS).toHaveLength(9);
    expect(new Set(GROUPS.map((group) => group.color)).size).toBe(9);
    expect(groupOf({ group: "nope" }).key).toBe("other");
    expect(groupOf({ group: "restaurants" }).color).toBe("#e5484d");
  });
});

describe("filter", () => {
  it("matches by group or by a searched category", () => {
    const filter = emptyFilter();
    expect(isActive(filter)).toBe(false);
    filter.groups.add("bars");
    filter.categories.add("sushi_restaurant");
    expect(isActive(filter)).toBe(true);
    expect(matches(place("bars", "pub"), filter)).toBe(true);
    expect(matches(place("restaurants", "sushi_restaurant"), filter)).toBe(true);
    expect(matches(place("restaurants", "pizza_restaurant"), filter)).toBe(false);
  });
});

describe("dominantGroup", () => {
  const places = [place("work_services"), place("work_services"), place("cafes")];

  it("picks the group with most businesses", () => {
    expect(dominantGroup(places).key).toBe("work_services");
  });

  it("only counts filtered groups while a filter is on", () => {
    const filter = emptyFilter();
    filter.groups.add("cafes");
    expect(dominantGroup(places, filter).key).toBe("cafes");
  });

  it("returns null for an empty building", () => {
    expect(dominantGroup([])).toBeNull();
  });
});

describe("categoryIndex and searchCategories", () => {
  const index = categoryIndex([
    pin(place("restaurants", "sushi_restaurant"), [0, 0]),
    pin(place("restaurants", "sushi_restaurant"), [0, 0]),
    pin(place("cafes", "coffee_shop"), [0, 0]),
  ]);

  it("counts businesses per category, most common first", () => {
    expect(index.map((entry) => [entry.key, entry.count])).toEqual([
      ["sushi_restaurant", 2],
      ["coffee_shop", 1],
    ]);
    expect(index[0].label).toBe("Sushi restaurant");
  });

  it("finds categories by their readable name", () => {
    expect(searchCategories(index, "sushi").map((entry) => entry.key)).toEqual(["sushi_restaurant"]);
    expect(searchCategories(index, "  ")).toEqual([]);
  });
});

describe("filteredBuildings", () => {
  const bar = building(box(174.765, -36.848));
  const office = building(box(174.766, -36.848));
  const places = [
    pin(place("bars", "pub"), [174.7651, -36.8479]),
    pin(place("work_services", "bank"), [174.7661, -36.8479]),
  ];

  it("colours only buildings with a matching business, in the group colour", () => {
    const filter = emptyFilter();
    filter.groups.add("bars");
    const features = filteredBuildings([bar, office], places, filter);
    expect(features).toHaveLength(1);
    expect(features[0].properties.color).toBe("#00a888");
  });

  it("finds the building for a pin standing just outside it", () => {
    const filter = emptyFilter();
    filter.groups.add("bars");
    const outside = [pin(place("bars", "pub"), [174.76509, -36.84802])];
    expect(filteredBuildings([bar], outside, filter)).toHaveLength(1);
  });
});

describe("detailed categories", () => {
  it("searches and filters by the detailed category, so sushi is found", () => {
    const sushi = pin({ group: "restaurants", category: "restaurant", detailed_category: "sushi_restaurant" }, [0, 0]);
    const index = categoryIndex([sushi]);
    expect(searchCategories(index, "sushi").map((entry) => entry.key)).toEqual(["sushi_restaurant"]);
    const filter = emptyFilter();
    filter.categories.add("sushi_restaurant");
    expect(matches(sushi.properties, filter)).toBe(true);
  });
});

describe("colourBands", () => {
  const mixed = (count) =>
    Array.from({ length: count }, (_, i) => place(i % 3 === 0 ? "cafes" : "work_services", `category_${i}`));

  it("stays one colour for ten categories or fewer", () => {
    expect(colourBands(mixed(10))).toBeNull();
  });

  it("splits a building with more than ten categories into bands, biggest group first", () => {
    const bands = colourBands(mixed(11));
    expect(bands.map((band) => band.color)).toEqual(["#338ced", "#ee8a1f"]);
    expect(bands.reduce((sum, band) => sum + band.share, 0)).toBeCloseTo(1);
  });

  it("needs at least two groups to be colourful", () => {
    const sameGroup = Array.from({ length: 11 }, (_, i) => place("cafes", `category_${i}`));
    expect(colourBands(sameGroup)).toBeNull();
  });
});

describe("paint", () => {
  const feature = () => ({ type: "Feature", geometry: {}, properties: { render_min_height: 10, render_height: 110 } });

  it("colours a whole building with one colour", () => {
    expect(paint(feature(), "#e5484d")[0].properties.color).toBe("#e5484d");
  });

  it("stacks gradient slices from the base to the roof without overlapping walls", () => {
    const slices = paint(feature(), [
      { color: "#338ced", share: 0.75 },
      { color: "#ee8a1f", share: 0.25 },
    ]);
    expect(slices[0].properties.render_min_height).toBe(10);
    expect(slices.at(-1).properties.render_height).toBe(110);
    for (let i = 1; i < slices.length; i++) {
      expect(slices[i].properties.render_min_height).toBeCloseTo(slices[i - 1].properties.render_height + 0.4);
    }
  });
});

describe("gradient across a whole building", () => {
  const part = (min, max) => ({ type: "Feature", geometry: {}, properties: { render_min_height: min, render_height: max } });
  const bands = [
    { color: "#338ced", share: 0.5 },
    { color: "#ee8a1f", share: 0.5 },
  ];

  it("runs one gradient over podium and tower instead of one per part", () => {
    const podium = part(0, 20);
    const tower = part(20, 200);
    const range = heightRange([podium, tower]);
    expect(range).toEqual({ min: 0, max: 200 });
    const podiumSlices = paint(podium, bands, range);
    const towerSlices = paint(tower, bands, range);
    expect(podiumSlices.map((slice) => slice.properties.color)).toEqual(["#338ced"]);
    expect(towerSlices[0].properties.color).toBe("#338ced");
    expect(towerSlices.at(-1).properties.color).toBe("#ee8a1f");
    expect(towerSlices.at(-1).properties.render_height).toBe(200);
  });
});

describe("bandSlices", () => {
  const bands = [
    { color: "#338ced", share: 0.6 },
    { color: "#ee8a1f", share: 0.3 },
    { color: "#e5484d", share: 0.1 },
  ];
  const slices = bandSlices(bands, 0, 100);
  const pure = (color) => slices.filter((slice) => slice.color === color).reduce((sum, slice) => sum + slice.max - slice.min, 0);

  it("shows every group once, biggest at the bottom", () => {
    expect(slices[0].color).toBe("#338ced");
    expect(slices.at(-1).color).toBe("#e5484d");
    expect(slices.filter((slice) => slice.color === "#338ced")).toHaveLength(1);
    expect(slices.filter((slice) => slice.color === "#ee8a1f")).toHaveLength(1);
  });

  it("keeps each group's height close to its share", () => {
    expect(pure("#338ced")).toBeGreaterThan(50);
    expect(pure("#338ced")).toBeLessThan(61);
    expect(pure("#ee8a1f")).toBeGreaterThan(18);
    expect(pure("#ee8a1f")).toBeLessThan(31);
  });

  it("fills the whole height with no gaps", () => {
    expect(slices[0].min).toBe(0);
    expect(slices.at(-1).max).toBe(100);
    for (let i = 1; i < slices.length; i++) expect(slices[i].min).toBeCloseTo(slices[i - 1].max);
  });

  it("blends between neighbours instead of jumping", () => {
    const between = slices.filter((slice) => !bands.some((band) => band.color === slice.color));
    expect(between.length).toBeGreaterThanOrEqual(4);
  });

  it("skips the blend on very short buildings", () => {
    const short = bandSlices(bands, 0, 4);
    expect(short.map((slice) => slice.color)).toEqual(["#338ced", "#ee8a1f", "#e5484d"]);
  });
});

describe("mixColours", () => {
  it("returns the end colours at 0 and 1 and something in between at 0.5", () => {
    expect(mixColours("#338ced", "#ee8a1f", 0)).toBe("#338ced");
    expect(mixColours("#338ced", "#ee8a1f", 1)).toBe("#ee8a1f");
    expect(mixColours("#338ced", "#ee8a1f", 0.5)).not.toMatch(/#338ced|#ee8a1f/);
  });
});
