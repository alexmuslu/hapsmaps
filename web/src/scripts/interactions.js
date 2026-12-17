import { allPolygons, containsPoint, highlightFeature, selectBuilding } from "./layers.js";

const isHidden = (properties) => properties?.hide_3d === true || properties?.hide_3d === "true";

export function bindInteractions(map, { buildings }, { onSelect = () => {}, onClear = () => {} } = {}) {
  const footprints = () => map.querySourceFeatures(buildings.source, { sourceLayer: buildings.sourceLayer });
  const firstAt = (point, layer) => map.queryRenderedFeatures(point, { layers: [layer] })[0];
  const draw = (parts) => {
    map.getSource("selected-building").setData({ type: "FeatureCollection", features: parts.map((part) => highlightFeature(part)) });
  };
  let current;

  const clear = () => {
    current = undefined;
    draw([]);
    onClear();
  };

  const refresh = (anchor) => {
    if (current !== anchor) return;
    const features = footprints();
    const seed = features.find(
      (feature) => feature.id === anchor.id && !isHidden(feature.properties) && containsPoint(feature.geometry, anchor.point),
    );
    if (!seed) return;
    const { parts } = selectBuilding(features, seed, anchor.point);
    if (parts.length > 0) draw(parts);
  };

  map.on("click", (event) => {
    if (firstAt(event.point, "buildings-selected")) {
      clear();
      return;
    }
    const seed = firstAt(event.point, "buildings-3d");
    const features = seed ? footprints() : [];
    const { parts, footprints: selected, anchor } = seed
      ? selectBuilding(features, seed, [event.lngLat.lng, event.lngLat.lat], { bearing: map.getBearing(), pitch: map.getPitch() })
      : { parts: [], footprints: [] };
    if (parts.length === 0) {
      clear();
      return;
    }
    current = anchor;
    draw(parts);
    const key = (polygon) => JSON.stringify(polygon[0][0]);
    const selectedKeys = new Set([...selected, ...parts.map((part) => part.polygon)].map(key));
    onSelect(selected, allPolygons(features).filter((polygon) => !selectedKeys.has(key(polygon))));
    map.once("moveend", () => map.once("idle", () => refresh(anchor)));
  });

  for (const layer of ["buildings-3d", "buildings-selected"]) {
    map.on("mouseenter", layer, () => {
      map.getCanvas().style.cursor = "pointer";
    });
    map.on("mouseleave", layer, () => {
      map.getCanvas().style.cursor = "";
    });
  }

  return { clear };
}
