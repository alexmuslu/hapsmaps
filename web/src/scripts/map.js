import { Map, NavigationControl, setWorkerUrl } from "maplibre-gl";
import workerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?url";
import "maplibre-gl/dist/maplibre-gl.css";
import { mapConfig } from "../config/map.js";
import { buildingLayer, emptyImage, firstSymbolLayerId } from "./layers.js";

setWorkerUrl(workerUrl);

export function createMap(container, config = mapConfig) {
  const map = new Map({
    container,
    style: config.style,
    center: config.center,
    zoom: config.zoom,
    pitch: config.pitch,
    bearing: config.bearing,
    maxPitch: config.maxPitch,
  });
  map.setMissingStyleImageResolver((id) => {
    if (!map.hasImage(id)) map.addImage(id, emptyImage());
  });
  map.addControl(new NavigationControl({ visualizePitch: true }), "top-right");
  map.on("load", () => {
    map.addLayer(buildingLayer(config.buildings), firstSymbolLayerId(map.getStyle().layers));
  });
  return map;
}
