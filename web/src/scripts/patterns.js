const SIZE = 256;
const SAMPLES = 4;

const rgb = (hex) => [1, 3, 5].map((start) => Number.parseInt(hex.slice(start, start + 2), 16));

export function patternId(bands) {
  return `bands-${bands.map(({ color, share }) => `${color.slice(1)}-${Math.round(share * 1000)}`).join("-")}`;
}

export function bandPattern(bands, size = SIZE) {
  const colours = bands.map((band) => rgb(band.color));
  const edges = [];
  let total = 0;
  for (const band of bands) {
    total += band.share;
    edges.push(total);
  }
  const bandAt = (t) => {
    const position = t * total;
    const index = edges.findIndex((edge) => position < edge);
    return index === -1 ? bands.length - 1 : index;
  };
  const data = new Uint8ClampedArray(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const sum = [0, 0, 0];
      for (let sy = 0; sy < SAMPLES; sy++) {
        for (let sx = 0; sx < SAMPLES; sx++) {
          const u = x + (sx + 0.5) / SAMPLES;
          const v = y + (sy + 0.5) / SAMPLES;
          const t = (((u + v) % size) + size) % size / size;
          const colour = colours[bandAt(t)];
          sum[0] += colour[0];
          sum[1] += colour[1];
          sum[2] += colour[2];
        }
      }
      const offset = (y * size + x) * 4;
      data[offset] = sum[0] / SAMPLES ** 2;
      data[offset + 1] = sum[1] / SAMPLES ** 2;
      data[offset + 2] = sum[2] / SAMPLES ** 2;
      data[offset + 3] = 255;
    }
  }
  return { width: size, height: size, data };
}
