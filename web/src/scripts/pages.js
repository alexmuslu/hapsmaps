import { formatCategory } from "./places.js";

export const SITE_NAME = "Haps Maps";
export const SHORT_NAME = "Haps";
export const SLOGAN = "Don't miss anymore.";
export const HOME_TITLE = `${SITE_NAME} · ${SLOGAN}`;
export const HOME_DESCRIPTION = "Explore Auckland businesses on a 3D map.";

export function pageMeta(place) {
  const category = formatCategory(place.category) || "Business";
  const where = place.address ? ` at ${place.address}` : "";
  const label = [place.name, place.location].filter(Boolean).join(" ");
  return {
    title: `${SHORT_NAME} · ${label}`,
    shareTitle: `${label} · ${SHORT_NAME}`,
    description: `${place.name}, ${category.toLowerCase()}${where}, ${place.city ?? "Auckland"}. See it on ${SITE_NAME}, the 3D map of Auckland businesses.`,
  };
}

export function businessPaths(features) {
  return features
    .filter((feature) => feature.properties?.slug)
    .map(({ properties, geometry }) => ({
      params: { slug: properties.slug },
      props: { slug: properties.slug, point: geometry.coordinates, ...pageMeta(properties) },
    }));
}

export function slugFromPath(pathname) {
  const slug = decodeURIComponent(pathname).replace(/^\/+|\/+$/g, "").replace(/\.html$/, "");
  return /^[a-z0-9-]+$/.test(slug) ? slug : null;
}
