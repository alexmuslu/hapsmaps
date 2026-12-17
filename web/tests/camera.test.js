import { describe, expect, it } from "vitest";
import { fitBuilding, footprintSpan, metresPerPixel } from "../src/scripts/camera.js";

const base = { lat: -36.848, pitch: 60, viewportHeight: 812, freeTop: 100, freeBottom: 366, minZoom: 15, maxZoom: 17 };

describe("fitBuilding", () => {
  it("keeps the close zoom for a small shop", () => {
    expect(fitBuilding({ ...base, height: 6, span: 15 }).zoom).toBe(17);
  });

  it("zooms out so a tall tower fits between the search box and the list", () => {
    const { zoom } = fitBuilding({ ...base, height: 180, span: 40 });
    expect(zoom).toBeLessThan(17);
    const mpp = metresPerPixel(zoom, base.lat);
    const pixels = (180 * Math.sin(Math.PI / 3) + 40 * Math.cos(Math.PI / 3)) / mpp;
    expect(pixels).toBeCloseTo(0.8 * (base.freeBottom - base.freeTop), 5);
  });

  it("never goes below the minimum zoom", () => {
    expect(fitBuilding({ ...base, height: 5000, span: 100 }).zoom).toBe(15);
  });

  it("puts the middle of the building in the middle of the free area", () => {
    const { zoom, offset } = fitBuilding({ ...base, height: 180, span: 40 });
    const rise = (180 * Math.sin(Math.PI / 3)) / metresPerPixel(zoom, base.lat);
    const groundY = base.viewportHeight / 2 + offset[1];
    expect(groundY - rise / 2).toBeCloseTo((base.freeTop + base.freeBottom) / 2, 5);
    expect(offset[0]).toBe(0);
  });

  it("centres a flat footprint in the free area", () => {
    const { offset } = fitBuilding({ ...base, height: 0, span: 10 });
    expect(base.viewportHeight / 2 + offset[1]).toBeCloseTo((base.freeTop + base.freeBottom) / 2, 5);
  });
});

describe("footprintSpan", () => {
  it("measures the widest distance in metres", () => {
    const square = [[[[174.765, -36.848], [174.766, -36.848], [174.766, -36.847], [174.765, -36.847], [174.765, -36.848]]]];
    expect(footprintSpan(square)).toBeGreaterThan(140);
    expect(footprintSpan(square)).toBeLessThan(145);
  });

  it("returns zero for no polygons", () => {
    expect(footprintSpan([])).toBe(0);
  });
});
