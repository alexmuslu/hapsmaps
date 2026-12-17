export const FOURSQUARE_COPYRIGHT = "© 2026 Foursquare Labs, Inc. All rights reserved.";

export function datasetFacts(collections) {
  const releases = new Set();
  let places = 0;
  let minConfidence = null;
  for (const collection of collections) {
    const metadata = collection?.metadata ?? {};
    if (metadata.release) releases.add(metadata.release);
    places += collection?.features?.length ?? 0;
    if (typeof metadata.min_confidence === "number") minConfidence = metadata.min_confidence;
  }
  return { releases: [...releases].sort(), places, minConfidence };
}

export function changesNotice({ releases, minConfidence }, builtOn) {
  const release = releases.length ? releases.join(", ") : "unknown";
  const threshold = minConfidence ?? "a fixed";
  return [
    `Source: Overture Maps Places, release ${release}. Prepared for this site on ${builtOn}.`,
    `Places with a confidence score below ${threshold} and places marked as permanently closed are removed.`,
    "Only the fields shown on the map are kept: name, categories, address, locality, websites, social links and phone numbers. Coordinates are rounded to six decimals.",
    "Places with the same name and address are merged into one entry, and their phone numbers and links are combined.",
    "Each place is given a category group and a link (slug) by Haps.",
  ];
}
