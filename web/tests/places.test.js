import { describe, expect, it } from "vitest";
import {
  addressKey,
  formatCategory,
  linkLabel,
  mergeDuplicates,
  placeView,
  placesInBuilding,
  safeUrl,
  selectionCenter,
} from "../src/scripts/places.js";

const building = [[
  [174.765, -36.848],
  [174.7653, -36.848],
  [174.7653, -36.8483],
  [174.765, -36.8483],
  [174.765, -36.848],
]];

const place = (name, lon, lat) => ({
  type: "Feature",
  geometry: { type: "Point", coordinates: [lon, lat] },
  properties: { id: name, name },
});

describe("placesInBuilding", () => {
  const places = [
    place("Zeta Bar", 174.76515, -36.84815),
    place("Alpha Cafe", 174.7651, -36.8482),
    place("Doorstep Deli", 174.76535, -36.84815),
    place("Across The Road", 174.7665, -36.8492),
  ];

  it("returns places inside or just outside the footprint, sorted by name", () => {
    expect(placesInBuilding(places, [building]).map((p) => p.name)).toEqual(["Alpha Cafe", "Doorstep Deli", "Zeta Bar"]);
  });

  it("respects the tolerance", () => {
    expect(placesInBuilding(places, [building], 0).map((p) => p.name)).toEqual(["Alpha Cafe", "Zeta Bar"]);
  });

  it("leaves places that sit inside the building next door to that building", () => {
    const nextDoor = [[
      [174.7653, -36.848],
      [174.7656, -36.848],
      [174.7656, -36.8483],
      [174.7653, -36.8483],
      [174.7653, -36.848],
    ]];
    const names = placesInBuilding(places, [building], 8, [nextDoor]).map((p) => p.name);
    expect(names).toEqual(["Alpha Cafe", "Zeta Bar"]);
  });

  it("returns nothing for an empty building", () => {
    expect(placesInBuilding([], [building])).toEqual([]);
  });
});

describe("selectionCenter", () => {
  it("averages the footprint vertices", () => {
    const [lon, lat] = selectionCenter([building]);
    expect(lon).toBeCloseTo(174.76512, 4);
    expect(lat).toBeCloseTo(-36.84812, 4);
  });
});

describe("formatCategory", () => {
  it("turns Overture categories into labels", () => {
    expect(formatCategory("coffee_shop")).toBe("Coffee shop");
    expect(formatCategory(undefined)).toBe("");
  });
});

describe("links", () => {
  it("names social networks and shortens websites", () => {
    expect(linkLabel("https://www.facebook.com/fridabar")).toBe("Facebook");
    expect(linkLabel("https://instagram.com/fridabar")).toBe("Instagram");
    expect(linkLabel("https://www.fridabar.co.nz/menu")).toBe("fridabar.co.nz");
  });

  it("only allows http and https links", () => {
    expect(safeUrl("https://example.nz")).toBe("https://example.nz/");
    expect(safeUrl("javascript:alert(1)")).toBeNull();
    expect(safeUrl("not a url")).toBeNull();
  });
});

describe("placeView", () => {
  it("prepares everything the dialog shows", () => {
    const view = placeView({
      name: "Frida Bar",
      category: "bar",
      detailed_category: "cocktail_bar",
      address: "1 Queen Street",
      phones: ["+64 9 123 4567"],
      websites: ["https://fridabar.co.nz"],
      socials: ["https://www.instagram.com/fridabar", "javascript:void(0)"],
    });
    expect(view).toEqual({
      name: "Frida Bar",
      category: "Cocktail bar",
      address: "1 Queen Street",
      phones: [{ label: "+64 9 123 4567", href: "tel:+6491234567" }],
      links: [
        { url: "https://fridabar.co.nz/", label: "fridabar.co.nz" },
        { url: "https://www.instagram.com/fridabar", label: "Instagram" },
      ],
    });
  });

  it("falls back when the name is missing", () => {
    expect(placeView({}).name).toBe("Unnamed place");
  });
});

describe("mergeDuplicates", () => {
  it("treats street abbreviations and punctuation as the same address", () => {
    expect(addressKey("290 Queen Street")).toBe(addressKey("290 Queen St."));
    expect(addressKey("10 Wellesley St East")).toBe(addressKey("10 Wellesley Street E"));
  });

  it("merges the same business listed twice and keeps every phone and link", () => {
    const merged = mergeDuplicates([
      { name: "Auckland Watch Company", category: "watch_store", address: "290 Queen Street", phones: ["+6493034436"], websites: ["https://aucklandwatch.co.nz"] },
      { name: "Auckland Watch Company", category: "jewelry_store", address: "290 Queen St", phones: ["+64224653212"], websites: ["https://wildwatchrepairs.com"] },
      { name: "Bentto", category: "restaurant", address: "8/290 Queen St" },
    ]);
    expect(merged).toHaveLength(2);
    expect(merged[0]).toMatchObject({
      category: "watch_store",
      phones: ["+6493034436", "+64224653212"],
      websites: ["https://aucklandwatch.co.nz", "https://wildwatchrepairs.com"],
    });
  });

  it("keeps businesses with the same name at different addresses apart", () => {
    const merged = mergeDuplicates([
      { name: "Starbucks", address: "1 Queen St" },
      { name: "Starbucks", address: "200 Queen St" },
    ]);
    expect(merged).toHaveLength(2);
  });
});
