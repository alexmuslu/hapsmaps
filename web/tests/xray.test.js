import { describe, expect, it } from "vitest";
import { translated, xrayMesh } from "../src/scripts/xray.js";

const project = ([x, y], z) => [x, y, z];
const square = [[0, 0], [10, 0], [10, 10], [0, 10], [0, 0]];
const feature = (coordinates, properties) => ({ type: "Feature", geometry: { type: "Polygon", coordinates }, properties });

describe("xrayMesh", () => {
  it("builds a roof and four walls for a box", () => {
    const mesh = xrayMesh([feature([square], { color: "#ff0000", render_height: 20 })], project, { alpha: 0.4 });
    expect(mesh.count).toBe(6 + 4 * 6);
  });

  it("stores positions relative to the first point for precision", () => {
    const mesh = xrayMesh([feature([square], { color: "#ff0000", render_height: 20 })], project, { alpha: 0.4 });
    expect(mesh.origin[2]).toBe(20);
    expect([0, 10]).toContain(mesh.origin[0]);
    expect(Array.from(mesh.vertices.slice(0, 3))).toEqual([0, 0, 0]);
  });

  it("uses the colour and alpha, lifts the top and keeps the base", () => {
    const mesh = xrayMesh([feature([square], { color: "#ff0000", render_height: 20, render_min_height: 5 })], project, { alpha: 0.4, lift: 1 });
    const zs = new Set();
    for (let i = 0; i < mesh.count; i++) zs.add(Math.round(mesh.vertices[i * 7 + 2] + mesh.origin[2]));
    expect([...zs].sort((a, b) => a - b)).toEqual([5, 21]);
    expect(mesh.vertices[6]).toBeCloseTo(0.4);
    expect(mesh.vertices[3]).toBeCloseTo(1.1);
    expect(mesh.vertices[4]).toBe(0);
  });

  it("skips holes in the roof and empty geometry", () => {
    const hole = [[2, 2], [2, 4], [4, 4], [4, 2], [2, 2]];
    const mesh = xrayMesh([feature([square, hole], { render_height: 10 }), { type: "Feature", geometry: { type: "Point", coordinates: [0, 0] }, properties: {} }], project, { alpha: 1 });
    expect(mesh.count).toBe(8 * 3 + 8 * 6);
  });

  it("is empty without features", () => {
    expect(xrayMesh([], project, { alpha: 1 }).count).toBe(0);
  });
});

describe("translated", () => {
  it("moves the matrix to the mesh origin", () => {
    const identity = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
    expect(Array.from(translated(identity, [1, 2, 3]).slice(12))).toEqual([1, 2, 3, 1]);
  });
});
