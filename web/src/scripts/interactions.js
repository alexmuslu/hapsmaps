import { highlightFeature, selectedPolygons } from "./layers.js";

export function bindInteractions(map, { buildings }) {
  const footprints = () => map.querySourceFeatures(buildings.source, { sourceLayer: buildings.sourceLayer });
  const firstAt = (point, layer) => map.queryRenderedFeatures(point, { layers: [layer] })[0];

  const showSelection = (parts) => {
    map.getSource("selected-building").setData({ type: "FeatureCollection", features: parts.map((part) => highlightFeature(part)) });
  };

  map.on("click", (event) => {
    if (firstAt(event.point, "buildings-selected")) {
      showSelection([]);
      return;
    }
    const seed = firstAt(event.point, "buildings-3d");
    showSelection(seed ? selectedPolygons(footprints(), seed, [event.lngLat.lng, event.lngLat.lat]) : []);
  });

  for (const layer of ["buildings-3d", "buildings-selected"]) {
    map.on("mouseenter", layer, () => {
      map.getCanvas().style.cursor = "pointer";
    });
    map.on("mouseleave", layer, () => {
      map.getCanvas().style.cursor = "";
    });
  }
}
