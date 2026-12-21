import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { syncGeoJson, syncPins } from "../scripts/sync-data.mjs";

describe("syncPins", () => {
  it("copies every GeoJSON pin file into public data", () => {
    const root = mkdtempSync(join(tmpdir(), "pins-"));
    const from = join(root, "from");
    mkdirSync(from);
    writeFileSync(join(from, "auckland_cbd.geojson"), '{"type":"FeatureCollection","features":[]}');
    writeFileSync(join(from, "notes.txt"), "ignored");

    const files = syncPins(from, join(root, "to"));

    expect(files).toEqual(["auckland_cbd.geojson"]);
    expect(readFileSync(join(root, "to", "auckland_cbd.geojson"), "utf8")).toContain("FeatureCollection");
  });

  it("fails with a hint when the ETL has not produced pins", () => {
    const root = mkdtempSync(join(tmpdir(), "pins-"));
    expect(() => syncPins(join(root, "missing"), join(root, "to"))).toThrow(/hapsmaps.pins/);
  });

  it("names the ETL module for building files", () => {
    const root = mkdtempSync(join(tmpdir(), "buildings-"));
    expect(() => syncGeoJson(join(root, "missing"), join(root, "to"), "buildings")).toThrow(/hapsmaps.buildings/);
  });
});
