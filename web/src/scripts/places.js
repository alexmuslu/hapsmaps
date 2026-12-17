const METRES_PER_DEGREE_LAT = 110540;
const metresPerDegreeLon = (lat) => 111320 * Math.cos((lat * Math.PI) / 180);

function ringContains(ring, [x, y]) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

function polygonContains([outer, ...holes], point) {
  return ringContains(outer, point) && !holes.some((hole) => ringContains(hole, point));
}

function metresToSegment([px, py], [ax, ay], [bx, by]) {
  const kx = metresPerDegreeLon(py);
  const [x, y] = [(px - ax) * kx, (py - ay) * METRES_PER_DEGREE_LAT];
  const [dx, dy] = [(bx - ax) * kx, (by - ay) * METRES_PER_DEGREE_LAT];
  const lengthSquared = dx * dx + dy * dy;
  const t = lengthSquared === 0 ? 0 : Math.max(0, Math.min(1, (x * dx + y * dy) / lengthSquared));
  return Math.hypot(x - t * dx, y - t * dy);
}

function metresToPolygon(polygon, point) {
  if (polygonContains(polygon, point)) return 0;
  const [outer] = polygon;
  let best = Infinity;
  for (let i = 1; i < outer.length; i++) best = Math.min(best, metresToSegment(point, outer[i - 1], outer[i]));
  return best;
}

const ADDRESS_WORDS = {
  street: "st",
  road: "rd",
  avenue: "ave",
  place: "pl",
  lane: "ln",
  drive: "dr",
  terrace: "tce",
  crescent: "cres",
  square: "sq",
  quay: "qy",
  east: "e",
  west: "w",
  north: "n",
  south: "s",
};

const normalise = (text) =>
  (text ?? "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();

export function addressKey(address) {
  return normalise(address)
    .split(" ")
    .map((word) => ADDRESS_WORDS[word] ?? word)
    .join(" ");
}

const union = (a = [], b = []) => [...new Set([...a, ...b])];

export function mergeDuplicates(places) {
  const merged = new Map();
  for (const place of places) {
    const id = `${normalise(place.name)}|${addressKey(place.address)}`;
    const existing = merged.get(id);
    if (!existing) {
      merged.set(id, { ...place });
      continue;
    }
    if (place.slug && place.slug !== existing.slug) existing.aliases = union(existing.aliases, [place.slug]);
    existing.phones = union(existing.phones, place.phones);
    existing.websites = union(existing.websites, place.websites);
    existing.socials = union(existing.socials, place.socials);
    existing.detailed_category ??= place.detailed_category;
    existing.category ??= place.category;
    existing.address ??= place.address;
  }
  return [...merged.values()];
}

export function placesInBuilding(places, polygons, toleranceMetres = 8, otherPolygons = []) {
  const belongs = ({ geometry: { coordinates: point } }) => {
    if (polygons.some((polygon) => polygonContains(polygon, point))) return true;
    if (!polygons.some((polygon) => metresToPolygon(polygon, point) <= toleranceMetres)) return false;
    return !otherPolygons.some((polygon) => polygonContains(polygon, point));
  };
  return mergeDuplicates(places.filter(belongs).map((place) => place.properties)).sort((a, b) =>
    (a.name ?? "").localeCompare(b.name ?? ""),
  );
}

export function selectionCenter(polygons) {
  const points = polygons.flatMap(([outer]) => outer);
  const lon = points.reduce((sum, [x]) => sum + x, 0) / points.length;
  const lat = points.reduce((sum, [, y]) => sum + y, 0) / points.length;
  return [lon, lat];
}

export function formatCategory(value) {
  if (!value) return "";
  const text = value.replaceAll("_", " ");
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function hostname(url) {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

const SOCIAL_NAMES = {
  "facebook.com": "Facebook",
  "instagram.com": "Instagram",
  "linkedin.com": "LinkedIn",
  "x.com": "X",
  "twitter.com": "X",
  "tiktok.com": "TikTok",
  "youtube.com": "YouTube",
};

export function linkLabel(url) {
  const host = hostname(url);
  const social = Object.keys(SOCIAL_NAMES).find((domain) => host === domain || host.endsWith(`.${domain}`));
  return social ? SOCIAL_NAMES[social] : host;
}

export function safeUrl(url) {
  try {
    const parsed = new URL(url);
    return ["http:", "https:"].includes(parsed.protocol) ? parsed.href : null;
  } catch {
    return null;
  }
}

export function placeView(place) {
  const links = [...(place.websites ?? []), ...(place.socials ?? [])]
    .map(safeUrl)
    .filter(Boolean)
    .map((url) => ({ url, label: linkLabel(url) }));
  return {
    name: place.name ?? "Unnamed place",
    category: formatCategory(place.detailed_category ?? place.category),
    address: place.address ?? "",
    phones: (place.phones ?? []).map((phone) => ({ label: phone, href: `tel:${phone.replace(/[^\d+]/g, "")}` })),
    links,
  };
}
