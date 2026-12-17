import { allPolygons, containsPoint, highlightFeature, interiorPoint, selectBuilding } from "./layers.js";

const isHidden = (properties) => properties?.hide_3d === true || properties?.hide_3d === "true";
const anchorsOf = (parts) => parts.map((part) => ({ id: part.id, point: interiorPoint(part.polygon) }));

export function bindInteractions(map, { buildings }, { onSelect = () => {}, onClear = () => {} } = {}) {
  const footprints = () => map.querySourceFeatures(buildings.source, { sourceLayer: buildings.sourceLayer });
  const firstAt = (point, layer) => map.queryRenderedFeatures(point, { layers: [layer] })[0];
  let drawn = "";
  let anchors = [];

  const draw = (parts) => {
    anchors = anchorsOf(parts);
    const signature = parts.map((part) => JSON.stringify(part.polygon)).sort().join("|");
    if (signature === drawn) return;
    drawn = signature;
    map.getSource("selected-building").setData({ type: "FeatureCollection", features: parts.map((part) => highlightFeature(part)) });
  };

  const clear = () => {
    draw([]);
    onClear();
  };

  const refresh = () => {
    const features = footprints();
    for (const anchor of anchors) {
      const seed = features.find(
        (feature) => feature.id === anchor.id && !isHidden(feature.properties) && containsPoint(feature.geometry, anchor.point),
      );
      if (!seed) continue;
      const { parts } = selectBuilding(features, seed, anchor.point);
      if (parts.length > 0) draw(parts);
      return;
    }
  };

  map.on("click", (event) => {
    if (firstAt(event.point, "buildings-selected")) {
      clear();
      return;
    }
    const seed = firstAt(event.point, "buildings-3d");
    const features = seed ? footprints() : [];
    const { parts, footprints: selected } = seed
      ? selectBuilding(features, seed, [event.lngLat.lng, event.lngLat.lat], { bearing: map.getBearing(), pitch: map.getPitch() })
      : { parts: [], footprints: [] };
    if (parts.length === 0) {
      clear();
      return;
    }
    draw(parts);
    const key = (polygon) => JSON.stringify(polygon[0][0]);
    const selectedKeys = new Set([...selected, ...parts.map((part) => part.polygon)].map(key));
    onSelect(selected, allPolygons(features).filter((polygon) => !selectedKeys.has(key(polygon))));
  });

  map.on("idle", () => {
    if (anchors.length > 0) refresh();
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
