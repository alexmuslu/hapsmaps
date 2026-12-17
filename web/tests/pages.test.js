import { describe, expect, it } from "vitest";
import { nearbyPoints } from "../src/scripts/interactions.js";
import { mergeDuplicates } from "../src/scripts/places.js";
import { businessPaths, HOME_TITLE, pageMeta, slugFromPath } from "../src/scripts/pages.js";

const feature = (properties, point = [174.765, -36.848]) => ({
  type: "Feature",
  geometry: { type: "Point", coordinates: point },
  properties,
});

describe("pageMeta", () => {
  it("builds a title and description for search and link previews", () => {
    const meta = pageMeta({ name: "Frida Bar", category: "bar", address: "1 Queen St", city: "Auckland" });
    expect(meta.title).toBe("Haps · Frida Bar");
    expect(meta.shareTitle).toBe("Frida Bar · Haps");
    const subway = pageMeta({ name: "Subway", category: "casual_eatery", location: "Victoria Street" });
    expect(subway.title).toBe("Haps · Subway Victoria Street");
    expect(subway.shareTitle).toBe("Subway Victoria Street · Haps");
    expect(meta.description).toBe("Frida Bar, bar at 1 Queen St, Auckland. See it on Haps Maps, the 3D map of Auckland businesses.");
  });

  it("copes with missing category and address", () => {
    expect(pageMeta({ name: "Mystery" }).description).toBe(
      "Mystery, business, Auckland. See it on Haps Maps, the 3D map of Auckland businesses.",
    );
    expect(HOME_TITLE).toBe("Haps Maps · Don't miss anymore.");
  });
});

describe("businessPaths", () => {
  it("creates one page per business with a slug and keeps its position", () => {
    const paths = businessPaths([
      feature({ name: "Frida Bar", category: "bar", slug: "frida-bar" }, [174.1, -36.1]),
      feature({ name: "No slug" }),
    ]);
    expect(paths).toHaveLength(1);
    expect(paths[0].params).toEqual({ slug: "frida-bar" });
    expect(paths[0].props.point).toEqual([174.1, -36.1]);
    expect(paths[0].props.title).toBe("Haps · Frida Bar");
    expect(paths[0].props.shareTitle).toBe("Frida Bar · Haps");
  });
});

describe("slugFromPath", () => {
  it("reads the slug from the address bar", () => {
    expect(slugFromPath("/frida-bar")).toBe("frida-bar");
    expect(slugFromPath("/frida-bar/")).toBe("frida-bar");
    expect(slugFromPath("/frida-bar.html")).toBe("frida-bar");
    expect(slugFromPath("/")).toBeNull();
    expect(slugFromPath("/data/pins/x.geojson")).toBeNull();
  });
});

describe("mergeDuplicates", () => {
  it("keeps the slug of merged duplicates so both links open the same card", () => {
    const [merged] = mergeDuplicates([
      { name: "Tank", address: "1 Queen St", slug: "tank-juice-bar" },
      { name: "Tank", address: "1 Queen Street", slug: "tank-juice-bar-2" },
    ]);
    expect(merged.slug).toBe("tank-juice-bar");
    expect(merged.aliases).toEqual(["tank-juice-bar-2"]);
  });
});

describe("nearbyPoints", () => {
  it("tries the pin first and then points around it within a few metres", () => {
    const points = nearbyPoints([174.765, -36.848]);
    expect(points[0]).toEqual([174.765, -36.848]);
    expect(points).toHaveLength(17);
    const farthest = Math.max(...points.map(([lng, lat]) => Math.hypot((lng - 174.765) * 89100, (lat + 36.848) * 110540)));
    expect(farthest).toBeGreaterThan(7.5);
    expect(farthest).toBeLessThan(8.5);
  });
});
