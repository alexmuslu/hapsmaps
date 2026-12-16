import { buildingIdAt } from "./layers.js";

export function bindInteractions(map, { buildings }) {
  const target = { source: buildings.source, sourceLayer: buildings.sourceLayer };
  let selectedId = null;

  const selectBuilding = (id) => {
    if (selectedId !== null) map.setFeatureState({ ...target, id: selectedId }, { selected: false });
    selectedId = id ?? null;
    if (selectedId !== null) map.setFeatureState({ ...target, id: selectedId }, { selected: true });
  };

  const firstAt = (point, layer) => map.queryRenderedFeatures(point, { layers: [layer] })[0];

  map.on("click", async (event) => {
    const cluster = firstAt(event.point, "pins-clusters");
    if (cluster) {
      const zoom = await map.getSource("pins").getClusterExpansionZoom(cluster.properties.cluster_id);
      map.easeTo({ center: cluster.geometry.coordinates, zoom });
      return;
    }
    const pin = firstAt(event.point, "pins-points");
    if (pin) {
      const footprints = map.querySourceFeatures(target.source, { sourceLayer: target.sourceLayer });
      selectBuilding(buildingIdAt(footprints, pin.geometry.coordinates));
      return;
    }
    selectBuilding(firstAt(event.point, "buildings-3d")?.id);
  });

  for (const layer of ["pins-clusters", "pins-points", "buildings-3d"]) {
    map.on("mouseenter", layer, () => {
      map.getCanvas().style.cursor = "pointer";
    });
    map.on("mouseleave", layer, () => {
      map.getCanvas().style.cursor = "";
    });
  }
}
