import { pageMeta } from "./pages.js";

export function shareData(place, origin) {
  const url = new URL(`/${place.slug}`, origin).href;
  const { shareTitle } = pageMeta(place);
  return { title: shareTitle, text: shareTitle, url };
}

export async function sharePlace(data, nav = globalThis.navigator) {
  if (nav?.share && (!nav.canShare || nav.canShare(data))) {
    try {
      await nav.share(data);
      return "shared";
    } catch (error) {
      if (error?.name === "AbortError") return "cancelled";
    }
  }
  if (nav?.clipboard?.writeText) {
    try {
      await nav.clipboard.writeText(data.url);
      return "copied";
    } catch {
      return "unavailable";
    }
  }
  return "unavailable";
}
