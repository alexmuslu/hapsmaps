import { groupOf } from "../config/groups.js";
import { formatCategory } from "./places.js";

export const emptyFilter = () => ({ groups: new Set(), categories: new Set() });

export const isActive = (filter) => filter.groups.size > 0 || filter.categories.size > 0;

const categoryOf = (place) => place.detailed_category ?? place.category;

export function matches(place, filter) {
  return filter.groups.has(groupOf(place).key) || filter.categories.has(categoryOf(place)) || filter.categories.has(place.category);
}

export const RAINBOW_MIN_CATEGORIES = 11;

export function colourBands(places, filter = null) {
  if (new Set(places.map(categoryOf).filter(Boolean)).size < RAINBOW_MIN_CATEGORIES) return null;
  const counted = filter && places.some((place) => matches(place, filter)) ? places.filter((place) => matches(place, filter)) : places;
  const counts = new Map();
  for (const place of counted) counts.set(groupOf(place), (counts.get(groupOf(place)) ?? 0) + 1);
  if (counts.size < 2) return null;
  return [...counts]
    .sort((a, b) => b[1] - a[1])
    .map(([group, count]) => ({ color: group.color, share: count / counted.length }));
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
    const key = categoryOf(properties);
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
