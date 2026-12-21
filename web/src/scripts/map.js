import { Map, MercatorCoordinate, setWorkerUrl } from "maplibre-gl";
import workerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?url";
import "maplibre-gl/dist/maplibre-gl.css";
import { mapConfig } from "../config/map.js";
import { bindFillers, fillerLayer, fillerSource } from "./fillers.js";
import { bindInteractions } from "./interactions.js";
import { CONCRETE_IMAGE, GLASS_IMAGE, SHOP_IMAGE, concretePixels, glassPixels, shopPixels } from "./skin.js";
import { xrayLayer } from "./xray.js";
import {
  buildingLayer,
  capLayers,
  emptyImage,
  filteredBuildingLayer,
  filteredBuildingSource,
  hideStyleBuildings,
  labelLayerId,
  selectedBuildingLayer,
  selectedBuildingSource,
  shopLayer,
  VISIBLE_BUILDINGS,
} from "./layers.js";

setWorkerUrl(workerUrl);

export function createMap(container, config = mapConfig, handlers = {}) {
  const map = new Map({
    container,
    style: config.style,
    center: config.center,
    zoom: config.zoom,
    pitch: config.pitch,
    bearing: config.bearing,
    minPitch: config.minPitch,
    maxPitch: config.maxPitch,
    canvasContextAttributes: { antialias: true },
    attributionControl: { compact: true, customAttribution: '<a href="/about">About &amp; licenses</a>' },
  });
  map.touchPitch.disable();
  map.setMissingStyleImageResolver((id) => {
    if (!map.hasImage(id)) map.addImage(id, emptyImage());
  });
  const ready = new Promise((resolve) => {
    map.on("load", () => {
      const attribution = map.getContainer().querySelector(".maplibregl-ctrl-attrib");
      attribution?.removeAttribute("open");
      attribution?.classList.remove("maplibregl-compact-show");
      const beforeId = labelLayerId(map.getStyle().layers);
      const b = config.buildings;
      map.addImage(CONCRETE_IMAGE, concretePixels(b.concrete));
      map.addImage(GLASS_IMAGE, glassPixels(b.glass));
      map.addImage(SHOP_IMAGE, shopPixels(b.shop));
      for (const id of hideStyleBuildings(map.getStyle().layers)) map.setLayoutProperty(id, "visibility", "none");
      map.addSource(b.source, { type: "geojson", data: b.url });
      map.addSource("filtered-buildings", filteredBuildingSource());
      map.addLayer(filteredBuildingLayer(config.buildings), beforeId);
      map.addSource("selected-building", selectedBuildingSource());
      map.addLayer(selectedBuildingLayer(config.buildings), beforeId);
      map.addSource("building-fillers", fillerSource());
      map.addLayer(fillerLayer(config.buildings), beforeId);
      for (const layer of capLayers({ ...b, prefix: "buildings-filler", source: "building-fillers", sourceLayer: null, height: ["get", "render_height"] })) map.addLayer(layer, beforeId);
      map.addLayer(shopLayer(config.buildings), beforeId);
      map.addLayer(buildingLayer(config.buildings), beforeId);
      for (const layer of capLayers({ ...b, prefix: "buildings", filter: VISIBLE_BUILDINGS })) map.addLayer(layer, beforeId);
      map.addLayer(
        xrayLayer({
          sources: ["filtered-buildings", "selected-building"],
          alpha: b.xrayAlpha,
          lift: b.selectedLift,
          project: (lngLat, altitude) => {
            const point = MercatorCoordinate.fromLngLat(lngLat, altitude);
            return [point.x, point.y, point.z];
          },
        }),
        beforeId,
      );
      const fillers = bindFillers(map, config.buildings);
      resolve(bindInteractions(map, config, handlers, fillers));
    });
  });
  return { map, ready };
}
