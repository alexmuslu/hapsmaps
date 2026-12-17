const BLEND_SHARE = 0.12;
const SLICE_METRES = 1;
const MAX_STEPS = 8;

const toLinear = (value) => {
  const c = value / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
};
const fromLinear = (c) => {
  const v = Math.min(1, Math.max(0, c));
  return Math.round(255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055));
};

function toOklab(hex) {
  const [r, g, b] = [1, 3, 5].map((start) => toLinear(Number.parseInt(hex.slice(start, start + 2), 16)));
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}

function toHex([L, A, B]) {
  const l = (L + 0.3963377774 * A + 0.2158037573 * B) ** 3;
  const m = (L - 0.1055613458 * A - 0.0638541728 * B) ** 3;
  const s = (L - 0.0894841775 * A - 1.291485548 * B) ** 3;
  const rgb = [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ];
  return `#${rgb.map((c) => fromLinear(c).toString(16).padStart(2, "0")).join("")}`;
}

export function mixColours(from, to, t) {
  const a = toOklab(from);
  const b = toOklab(to);
  return toHex(a.map((value, i) => value + (b[i] - value) * t));
}

export function bandSlices(bands, base, top) {
  const span = top - base;
  const total = bands.reduce((sum, band) => sum + band.share, 0);
  const edges = [];
  let cursor = 0;
  for (const band of bands) {
    cursor += band.share / total;
    edges.push(cursor);
  }
  const blendAt = (i) => Math.min(BLEND_SHARE, bands[i].share / total, bands[i + 1].share / total) / 2;
  const slices = [];
  let start = 0;
  bands.forEach((band, i) => {
    const before = i > 0 ? blendAt(i - 1) : 0;
    const after = i < bands.length - 1 ? blendAt(i) : 0;
    slices.push({ from: start + before, to: edges[i] - after, color: band.color });
    if (i < bands.length - 1) {
      const from = edges[i] - after;
      const to = edges[i] + after;
      const steps = Math.min(MAX_STEPS, Math.floor(((to - from) * span) / SLICE_METRES));
      if (steps >= 2) {
        for (let step = 0; step < steps; step++) {
          slices.push({
            from: from + ((to - from) * step) / steps,
            to: from + ((to - from) * (step + 1)) / steps,
            color: mixColours(band.color, bands[i + 1].color, (step + 0.5) / steps),
          });
        }
      } else {
        slices[slices.length - 1].to = edges[i];
      }
    }
    start = edges[i];
  });
  for (let i = 1; i < slices.length; i++) slices[i].from = slices[i - 1].to;
  slices[slices.length - 1].to = 1;
  return slices
    .filter((slice) => slice.to > slice.from)
    .map((slice) => ({ min: base + slice.from * span, max: base + slice.to * span, color: slice.color }));
}
