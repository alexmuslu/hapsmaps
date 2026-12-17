import { describe, expect, it } from "vitest";
import { GROUPS, groupOf } from "../src/config/groups.js";
import { categoryIndex, dominantGroup, emptyFilter, isActive, matches, searchCategories } from "../src/scripts/filters.js";
import { filteredBuildings } from "../src/scripts/highlights.js";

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
