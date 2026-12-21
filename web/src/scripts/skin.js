export const CONCRETE_IMAGE = "building-concrete";
export const GLASS_IMAGE = "building-glass";
export const SHOP_IMAGE = "building-shop";

const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

function paint(size, pick) {
  const pixels = new Uint8ClampedArray(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) pixels.set([...pick(x, y), 255], (y * size + x) * 4);
  }
  return { width: size, height: size, data: pixels };
}

export function concretePixels({ concrete, ribbon, shadow }, size = 64) {
  const [c, r, d] = [concrete, ribbon, shadow].map(rgb);
  return paint(size, (x, y) => {
    const band = y % 16;
    if (band >= 6 && band < 12) return x % 16 === 0 ? c : r;
    if (band === 12) return d;
    return c;
  });
}

export function shopPixels({ sign, awning, glass, mullion, base }, size = 64) {
  const [s, a, g, m, b] = [sign, awning, glass, mullion, base].map(rgb);
  return paint(size, (x, y) => {
    if (y < 10) return s;
    if (y < 13) return a;
    if (y >= 56) return b;
    return x % 16 < 2 ? m : g;
  });
}

export function glassPixels({ glass, glassLight, mullion }, size = 64) {
  const [g, l, m] = [glass, glassLight, mullion].map(rgb);
  return paint(size, (x, y) => {
    if (y % 16 < 2 || x % 8 === 0) return m;
    return (Math.floor(x / 8) + Math.floor(y / 16)) % 3 === 0 ? l : g;
  });
}

export function patternByHeight(height, glassMinHeight) {
  return ["case", [">=", height, glassMinHeight], GLASS_IMAGE, CONCRETE_IMAGE];
}
