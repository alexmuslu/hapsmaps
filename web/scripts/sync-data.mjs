import { copyFileSync, existsSync, mkdirSync, readdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const webRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");

export function syncPins(fromDir, toDir) {
  const files = existsSync(fromDir) ? readdirSync(fromDir).filter((name) => name.endsWith(".geojson")) : [];
  if (files.length === 0) {
    throw new Error(`No pin files in ${fromDir}. Run: cd etl && python -m hapsmaps.pins`);
  }
  mkdirSync(toDir, { recursive: true });
  for (const name of files) copyFileSync(join(fromDir, name), join(toDir, name));
  return files;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const files = syncPins(resolve(webRoot, "../data/pins"), resolve(webRoot, "public/data/pins"));
  console.log(`Synced pins: ${files.join(", ")}`);
}
