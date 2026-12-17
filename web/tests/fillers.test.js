import { describe, expect, it } from "vitest";
import { mapConfig } from "../src/config/map.js";
import { fillerFeatures, fillerLayer, fillersUnder, partInside } from "../src/scripts/fillers.js";

const square = (x0, y0, size) => [
  [x0, y0],
  [x0 + size, y0],
  [x0 + size, y0 + size],
  [x0, y0 + size],
  [x0, y0],
];
const feature = (id, ring, properties = {}) => ({
  id,
  geometry: { type: "Polygon", coordinates: [ring] },
  properties: { render_height: 5, render_min_height: 0, ...properties },
});

describe("fillerFeatures", () => {
  it("fills the missing body under parts that only describe the top of a building", () => {
    const outline = feature(1, square(0, 0, 10), { render_height: 63, hide_3d: true });
    const crown = feature(2, square(1, 1, 8), { render_height: 66, render_min_height: 62 });
    const spire = feature(3, square(4, 4, 2), { render_height: 70, render_min_height: 65 });
    const fillers = fillerFeatures([outline, crown, spire]);
    expect(fillers).toHaveLength(1);
    expect(fillers[0].properties).toEqual({ render_height: 62, render_min_height: 0 });
    expect(fillers[0].geometry.coordinates).toEqual([square(0, 0, 10)]);
  });

  it("fills the gap between a low podium and a crown floating above it", () => {
    const outline = feature(1, square(0, 0, 10), { render_height: 97, hide_3d: true });
    const podium = feature(2, square(-5, -5, 20), { render_height: 22 });
    const crown = feature(3, square(1, 1, 6), { render_height: 111, render_min_height: 97 });
    const fillers = fillerFeatures([outline, podium, crown]);
    expect(fillers).toHaveLength(1);
    expect(fillers[0].properties).toEqual({ render_height: 97, render_min_height: 22 });
  });

  it("adds nothing when a part already stands on the ground", () => {
    const outline = feature(1, square(0, 0, 10), { render_height: 63, hide_3d: true });
    const body = feature(2, square(0, 0, 10), { render_height: 62 });
    const crown = feature(3, square(1, 1, 8), { render_height: 66, render_min_height: 62 });
    expect(fillerFeatures([outline, body, crown])).toEqual([]);
  });

  it("adds nothing for an outline without parts or for ordinary buildings", () => {
    const outline = feature(1, square(0, 0, 10), { render_height: 63, hide_3d: true });
    const elsewhere = feature(2, square(20, 20, 5), { render_height: 30, render_min_height: 10 });
    expect(fillerFeatures([outline, elsewhere])).toEqual([]);
  });

  it("never fills above the outline height", () => {
    const outline = feature(1, square(0, 0, 10), { render_height: 40, hide_3d: true });
    const crown = feature(2, square(1, 1, 8), { render_height: 60, render_min_height: 50 });
    expect(fillerFeatures([outline, crown])[0].properties.render_height).toBe(40);
  });
});

describe("fillersUnder", () => {
  it("finds the filler below the selected parts", () => {
    const outline = feature(1, square(0, 0, 10), { render_height: 63, hide_3d: true });
    const crown = feature(2, square(1, 1, 8), { render_height: 66, render_min_height: 62 });
    const fillers = fillerFeatures([outline, crown]);
    expect(fillersUnder(fillers, [{ polygon: [square(1, 1, 8)] }])).toHaveLength(1);
    expect(fillersUnder(fillers, [{ polygon: [square(30, 30, 2)] }])).toHaveLength(0);
  });
});

describe("partInside", () => {
  it("returns a part standing on the filler so a click on the body selects the building", () => {
    const outline = feature(1, square(0, 0, 10), { render_height: 63, hide_3d: true });
    const crown = feature(2, square(1, 1, 8), { render_height: 66, render_min_height: 62 });
    const [filler] = fillerFeatures([outline, crown]);
    const found = partInside([outline, crown], filler);
    expect(found.seed.id).toBe(2);
  });
});

describe("fillerLayer", () => {
  it("extrudes from the top of the covered part in the building colour", () => {
    const layer = fillerLayer(mapConfig.buildings);
    expect(layer.source).toBe("building-fillers");
    expect(layer.paint["fill-extrusion-base"]).toEqual(["get", "render_min_height"]);
    expect(layer.paint["fill-extrusion-color"]).toBe(mapConfig.buildings.color);
  });
});
