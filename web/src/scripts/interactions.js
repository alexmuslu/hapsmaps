import { buildingAt, connectedParts, highlightFeature } from "./layers.js";

export function bindInteractions(map, { buildings }) {
  const footprints = () => map.querySourceFeatures(buildings.source, { sourceLayer: buildings.sourceLayer });
  const firstAt = (point, layer) => map.queryRenderedFeatures(point, { layers: [layer] })[0];

  const selectBuilding = (seed) => {
    const parts = seed ? connectedParts(footprints(), seed).map((part) => highlightFeature(part)) : [];
    map.getSource("selected-building").setData({ type: "FeatureCollection", features: parts });
  };

  map.on("click", async (event) => {
    const cluster = firstAt(event.point, "pins-clusters");
    if (cluster) {
      const zoom = await map.getSource("pins").getClusterExpansionZoom(cluster.properties.cluster_id);
      map.easeTo({ center: cluster.geometry.coordinates, zoom });
      return;
    }
    const pin = firstAt(event.point, "pins-points");
    if (pin) {
      selectBuilding(buildingAt(footprints(), pin.geometry.coordinates));
      return;
    }
    if (firstAt(event.point, "buildings-selected")) {
      selectBuilding(undefined);
      return;
    }
    selectBuilding(firstAt(event.point, "buildings-3d"));
  });

  for (const layer of ["pins-clusters", "pins-points", "buildings-3d", "buildings-selected"]) {
    map.on("mouseenter", layer, () => {
      map.getCanvas().style.cursor = "pointer";
    });
    map.on("mouseleave", layer, () => {
      map.getCanvas().style.cursor = "";
    });
  }
}
