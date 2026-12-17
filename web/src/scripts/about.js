export const FOURSQUARE_COPYRIGHT = "© 2026 Foursquare Labs, Inc. All rights reserved.";

export function datasetFacts(collections) {
  const releases = new Set();
  let places = 0;
  let minConfidence = null;
  let maxAgeMonths = null;
  let excludedOnly = [];
  const sources = {};
  for (const collection of collections) {
    const metadata = collection?.metadata ?? {};
    if (metadata.release) releases.add(metadata.release);
    places += collection?.features?.length ?? 0;
    if (typeof metadata.min_confidence === "number") minConfidence = metadata.min_confidence;
    if (typeof metadata.max_source_age_months === "number") maxAgeMonths = metadata.max_source_age_months;
    if (Array.isArray(metadata.excluded_only_sources)) excludedOnly = metadata.excluded_only_sources;
    for (const [name, count] of Object.entries(metadata.sources ?? {})) sources[name] = (sources[name] ?? 0) + count;
  }
  return { releases: [...releases].sort(), places, minConfidence, maxAgeMonths, excludedOnly, sources };
}

export function changesNotice({ releases, minConfidence, maxAgeMonths, excludedOnly = [] }, builtOn) {
  const release = releases.length ? releases.join(", ") : "unknown";
  const threshold = minConfidence ?? "a fixed";
  return [
    `Source: Overture Maps Places, release ${release}. Prepared for this site on ${builtOn}.`,
    `Places with a confidence score below ${threshold} and places marked as permanently closed are removed.`,
    ...(excludedOnly.length ? [`Places known only from ${excludedOnly.join(", ")} are removed, because those records are often out of date.`] : []),
    ...(maxAgeMonths ? [`Places whose sources have not been updated in the last ${maxAgeMonths} months before the release are removed.`] : []),
    "Only the fields shown on the map are kept: name, categories, address, locality, websites, social links and phone numbers. Coordinates are rounded to six decimals.",
    "Places with the same name and address are merged into one entry, and their phone numbers and links are combined.",
    "Each place is given a category group and a link (slug) by Haps Maps.",
  ];
}
