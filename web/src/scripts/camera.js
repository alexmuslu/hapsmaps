const EARTH_CIRCUMFERENCE = 40075016.686;
const TILE_SIZE = 512;
const radians = (degrees) => (degrees * Math.PI) / 180;

export function metresPerPixel(zoom, lat) {
  return (EARTH_CIRCUMFERENCE * Math.cos(radians(lat))) / (TILE_SIZE * 2 ** zoom);
}

export function footprintSpan(polygons) {
  const points = polygons.flatMap(([outer]) => outer);
  if (points.length === 0) return 0;
  const lat = points.reduce((sum, [, y]) => sum + y, 0) / points.length;
  const scaleX = (EARTH_CIRCUMFERENCE / 360) * Math.cos(radians(lat));
  const scaleY = EARTH_CIRCUMFERENCE / 360;
  let span = 0;
  for (const [x1, y1] of points) {
    for (const [x2, y2] of points) {
      span = Math.max(span, Math.hypot((x1 - x2) * scaleX, (y1 - y2) * scaleY));
    }
  }
  return span;
}

export function fitBuilding({ height, span, lat, pitch, viewportHeight, freeTop, freeBottom, minZoom, maxZoom, fill = 0.8 }) {
  const free = Math.max(freeBottom - freeTop, 1);
  const tilt = radians(pitch);
  const metres = Math.max(height, 0) * Math.sin(tilt) + Math.max(span, 0) * Math.cos(tilt);
  const fitZoom = metres > 0 ? Math.log2((fill * free * EARTH_CIRCUMFERENCE * Math.cos(radians(lat))) / (TILE_SIZE * metres)) : maxZoom;
  const zoom = Math.min(maxZoom, Math.max(minZoom, fitZoom));
  const mpp = metresPerPixel(zoom, lat);
  const rise = (Math.max(height, 0) * Math.sin(tilt)) / mpp;
  const groundY = (freeTop + freeBottom) / 2 + rise / 2;
  return { zoom, offset: [0, groundY - viewportHeight / 2] };
}
