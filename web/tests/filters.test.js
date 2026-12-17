import { describe, expect, it } from "vitest";
import { GROUPS, groupOf } from "../src/config/groups.js";
import { categoryIndex, colourBands, dominantGroup, emptyFilter, isActive, matches, searchCategories } from "../src/scripts/filters.js";
import { filteredBuildings } from "../src/scripts/highlights.js";
import { paint } from "../src/scripts/interactions.js";
import { bandPattern, patternId } from "../src/scripts/patterns.js";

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
    expect(paint(feature(), "#e5484d").properties.color).toBe("#e5484d");
  });

  it("gives a mixed building a diagonal band pattern instead of a colour", () => {
    const bands = [
      { color: "#338ced", share: 0.75 },
      { color: "#ee8a1f", share: 0.25 },
    ];
    const painted = paint(feature(), bands);
    expect(painted.properties.pattern).toBe(patternId(bands));
    expect(painted.properties.color).toBeUndefined();
  });
});

describe("bandPattern", () => {
  const bands = [
    { color: "#338ced", share: 0.75 },
    { color: "#ee8a1f", share: 0.25 },
  ];
  const image = bandPattern(bands, 64);
  const pixel = (x, y) => Array.from(image.data.slice((y * 64 + x) * 4, (y * 64 + x) * 4 + 4));

  it("draws stripes whose width follows each group's share", () => {
    let blue = 0;
    for (let i = 0; i < 64 * 64; i++) if (image.data[i * 4] === 0x33 && image.data[i * 4 + 2] === 0xed) blue += 1;
    expect(blue / (64 * 64)).toBeGreaterThan(0.7);
    expect(blue / (64 * 64)).toBeLessThan(0.8);
  });

  it("runs diagonally and tiles without a seam", () => {
    expect(pixel(10, 20)).toEqual(pixel(20, 10));
    expect(pixel(0, 5)).toEqual(pixel(5, 0));
    expect(pixel(63, 0)[3]).toBe(255);
  });

  it("blends the edges between stripes instead of leaving hard pixels", () => {
    const edge = Math.round(64 * 0.75);
    const blended = pixel(edge - 1, 0);
    expect(blended[0]).toBeGreaterThan(0x33);
    expect(blended[0]).toBeLessThan(0xee);
  });

  it("names identical band sets the same so images are reused", () => {
    expect(patternId(bands)).toBe(patternId([...bands]));
    expect(patternId(bands)).not.toBe(patternId([bands[1], bands[0]]));
  });
});
