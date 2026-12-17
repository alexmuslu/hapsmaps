import { groupOf } from "../config/groups.js";
import { formatCategory } from "./places.js";

export const emptyFilter = () => ({ groups: new Set(), categories: new Set() });

export const isActive = (filter) => filter.groups.size > 0 || filter.categories.size > 0;

export function matches(place, filter) {
  return filter.groups.has(groupOf(place).key) || filter.categories.has(place.category);
}

export function dominantGroup(places, filter = null) {
  const counts = new Map();
  for (const place of places) {
    if (filter && !matches(place, filter)) continue;
    const group = groupOf(place);
    counts.set(group, (counts.get(group) ?? 0) + 1);
  }
  let best = null;
  for (const [group, count] of counts) {
    if (!best || count > best.count) best = { group, count };
  }
  return best?.group ?? null;
}

export function categoryIndex(features) {
  const index = new Map();
  for (const { properties } of features) {
    const key = properties.category;
    if (!key) continue;
    const entry = index.get(key) ?? { key, label: formatCategory(key), group: groupOf(properties), count: 0 };
    entry.count += 1;
    index.set(key, entry);
  }
  return [...index.values()].sort((a, b) => b.count - a.count);
}

export function searchCategories(index, query, limit = 8) {
  const text = query.trim().toLowerCase();
  if (!text) return [];
  return index.filter((entry) => entry.label.toLowerCase().includes(text)).slice(0, limit);
}
