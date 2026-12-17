import { describe, expect, it } from "vitest";
import { changesNotice, datasetFacts, FOURSQUARE_COPYRIGHT } from "../src/scripts/about.js";

describe("datasetFacts", () => {
  it("collects releases, place count and the confidence threshold from pin files", () => {
    const facts = datasetFacts([
      {
        metadata: { release: "2026-12-16.0", min_confidence: 0.7, max_source_age_months: 12, excluded_only_sources: ["Foursquare"], sources: { meta: 2 } },
        features: [{}, {}],
      },
      { metadata: { release: "2026-12-16.0", sources: { meta: 1, Foursquare: 1 } }, features: [{}] },
    ]);
    expect(facts).toEqual({
      releases: ["2026-12-16.0"],
      places: 3,
      minConfidence: 0.7,
      maxAgeMonths: 12,
      excludedOnly: ["Foursquare"],
      sources: { meta: 3, Foursquare: 1 },
    });
  });

  it("copes with missing metadata", () => {
    expect(datasetFacts([{}, null])).toEqual({
      releases: [],
      places: 0,
      minConfidence: null,
      maxAgeMonths: null,
      excludedOnly: [],
      sources: {},
    });
  });
});

describe("changesNotice", () => {
  it("states the release, the date and every change made to the data", () => {
    const notice = changesNotice({ releases: ["2026-12-16.0"], minConfidence: 0.7 }, "2026-12-18");
    expect(notice[0]).toBe("Source: Overture Maps Places, release 2026-12-16.0. Prepared for this site on 2026-12-18.");
    expect(notice[1]).toContain("below 0.7");
    expect(notice.some((line) => line.includes("merged"))).toBe(true);
    expect(notice.some((line) => line.includes("Foursquare"))).toBe(false);
    const strict = changesNotice({ releases: [], minConfidence: 0.7, maxAgeMonths: 12, excludedOnly: ["Foursquare"] }, "2026-12-18");
    expect(strict.some((line) => line.includes("known only from Foursquare"))).toBe(true);
    expect(strict.some((line) => line.includes("last 12 months"))).toBe(true);
    expect(FOURSQUARE_COPYRIGHT).toContain("Foursquare Labs");
  });
});
