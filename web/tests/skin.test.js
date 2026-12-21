import { describe, expect, it } from "vitest";
import { concretePixels, glassPixels, patternByHeight, shopPixels } from "../src/scripts/skin.js";

const at = (image, x, y) => Array.from(image.data.slice((y * image.width + x) * 4, (y * image.width + x) * 4 + 3));

describe("concretePixels", () => {
  const image = concretePixels({ concrete: "#7a7d82", ribbon: "#3f4b58", shadow: "#5a5d62" });

  it("makes a square RGBA image", () => {
    expect(image.width).toBe(64);
    expect(image.data.length).toBe(64 * 64 * 4);
  });

  it("has concrete bands, ribbon windows with posts and a shadow line", () => {
    expect(at(image, 3, 2)).toEqual([0x7a, 0x7d, 0x82]);
    expect(at(image, 3, 8)).toEqual([0x3f, 0x4b, 0x58]);
    expect(at(image, 16, 8)).toEqual([0x7a, 0x7d, 0x82]);
    expect(at(image, 3, 12)).toEqual([0x5a, 0x5d, 0x62]);
  });
});

describe("shopPixels", () => {
  const image = shopPixels({ sign: "#2b2f36", awning: "#a3863f", glass: "#7d8f9e", mullion: "#3a4048", base: "#4a4e55" });

  it("has a sign band, an awning, shop windows and a base", () => {
    expect(at(image, 5, 2)).toEqual([0x2b, 0x2f, 0x36]);
    expect(at(image, 5, 11)).toEqual([0xa3, 0x86, 0x3f]);
    expect(at(image, 5, 30)).toEqual([0x7d, 0x8f, 0x9e]);
    expect(at(image, 0, 30)).toEqual([0x3a, 0x40, 0x48]);
    expect(at(image, 5, 60)).toEqual([0x4a, 0x4e, 0x55]);
  });
});

describe("glassPixels", () => {
  const image = glassPixels({ glass: "#3e5468", glassLight: "#4f6a82", mullion: "#26333f" });

  it("has glass panes, lighter panes and mullions", () => {
    expect(at(image, 0, 5)).toEqual([0x26, 0x33, 0x3f]);
    expect(at(image, 3, 1)).toEqual([0x26, 0x33, 0x3f]);
    expect(at(image, 3, 5)).toEqual([0x4f, 0x6a, 0x82]);
    expect(at(image, 11, 5)).toEqual([0x3e, 0x54, 0x68]);
  });
});

describe("patternByHeight", () => {
  it("uses glass from the threshold up and concrete below it", () => {
    expect(patternByHeight(["get", "render_height"], 30)).toEqual(["case", [">=", ["get", "render_height"], 30], "building-glass", "building-concrete"]);
  });
});
