import { copyFileSync, existsSync, mkdirSync, readdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const webRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");

export function syncGeoJson(fromDir, toDir, module) {
  const files = existsSync(fromDir) ? readdirSync(fromDir).filter((name) => name.endsWith(".geojson")) : [];
  if (files.length === 0) {
    throw new Error(`No GeoJSON files in ${fromDir}. Run: cd etl && python -m hapsmaps.${module}`);
  }
  mkdirSync(toDir, { recursive: true });
  for (const name of files) copyFileSync(join(fromDir, name), join(toDir, name));
  return files;
}

export const syncPins = (fromDir, toDir) => syncGeoJson(fromDir, toDir, "pins");

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  for (const kind of ["pins", "buildings"]) {
    const files = syncGeoJson(resolve(webRoot, `../data/${kind}`), resolve(webRoot, `public/data/${kind}`), kind);
    console.log(`Synced ${kind}: ${files.join(", ")}`);
  }
}
