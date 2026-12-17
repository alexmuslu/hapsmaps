import { describe, expect, it, vi } from "vitest";
import { shareData, sharePlace } from "../src/scripts/share.js";

const place = { name: "Frida Bar", slug: "frida-bar", address: "1 Queen St" };
const data = shareData(place, "https://haps.co.nz");

describe("shareData", () => {
  it("builds the place link on the current site", () => {
    expect(data).toEqual({ title: "Frida Bar · Haps", text: "Frida Bar · Haps", url: "https://haps.co.nz/frida-bar" });
  });

  it("adds the street only for names that repeat", () => {
    const subway = shareData({ name: "Subway", slug: "subway-casual-eatery-victoria-street", location: "Victoria Street" }, "http://localhost:4321");
    expect(subway.text).toBe("Subway Victoria Street · Haps");
    expect(subway.url).toBe("http://localhost:4321/subway-casual-eatery-victoria-street");
  });
});

describe("sharePlace", () => {
  it("opens the system share sheet when it exists", async () => {
    const nav = { share: vi.fn().mockResolvedValue(undefined), clipboard: { writeText: vi.fn() } };
    expect(await sharePlace(data, nav)).toBe("shared");
    expect(nav.share).toHaveBeenCalledWith(data);
    expect(nav.clipboard.writeText).not.toHaveBeenCalled();
  });

  it("does nothing more when the user closes the share sheet", async () => {
    const nav = { share: vi.fn().mockRejectedValue(Object.assign(new Error("x"), { name: "AbortError" })), clipboard: { writeText: vi.fn() } };
    expect(await sharePlace(data, nav)).toBe("cancelled");
    expect(nav.clipboard.writeText).not.toHaveBeenCalled();
  });

  it("copies the link when sharing is not supported", async () => {
    const nav = { clipboard: { writeText: vi.fn().mockResolvedValue(undefined) } };
    expect(await sharePlace(data, nav)).toBe("copied");
    expect(nav.clipboard.writeText).toHaveBeenCalledWith("https://haps.co.nz/frida-bar");
  });

  it("copies the link when the share sheet fails", async () => {
    const nav = { share: vi.fn().mockRejectedValue(new Error("NotAllowed")), clipboard: { writeText: vi.fn().mockResolvedValue(undefined) } };
    expect(await sharePlace(data, nav)).toBe("copied");
  });

  it("reports when neither sharing nor copying works", async () => {
    expect(await sharePlace(data, {})).toBe("unavailable");
  });
});
