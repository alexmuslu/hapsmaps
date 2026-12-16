import { allPolygons, highlightFeature, selectBuilding } from "./layers.js";

export function bindInteractions(map, { buildings }, { onSelect = () => {}, onClear = () => {} } = {}) {
  const footprints = () => map.querySourceFeatures(buildings.source, { sourceLayer: buildings.sourceLayer });
  const firstAt = (point, layer) => map.queryRenderedFeatures(point, { layers: [layer] })[0];
  const draw = (parts) => {
    map.getSource("selected-building").setData({ type: "FeatureCollection", features: parts.map((part) => highlightFeature(part)) });
  };

  const clear = () => {
    draw([]);
    onClear();
  };

  map.on("click", (event) => {
    if (firstAt(event.point, "buildings-selected")) {
      clear();
      return;
    }
    const seed = firstAt(event.point, "buildings-3d");
    const features = seed ? footprints() : [];
    const { parts, footprints: selected } = seed
      ? selectBuilding(features, seed, [event.lngLat.lng, event.lngLat.lat])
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
