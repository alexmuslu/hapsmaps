import { Map, NavigationControl, setWorkerUrl } from "maplibre-gl";
import workerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?url";
import "maplibre-gl/dist/maplibre-gl.css";
import { mapConfig } from "../config/map.js";
import { bindInteractions } from "./interactions.js";
import {
  buildingLayer,
  emptyImage,
  labelLayerId,
  pinLayers,
  pinsSource,
  selectedBuildingLayer,
  selectedBuildingSource,
} from "./layers.js";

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
    const beforeId = labelLayerId(map.getStyle().layers);
    map.addLayer(buildingLayer(config.buildings), beforeId);
    map.addSource("selected-building", selectedBuildingSource());
    map.addLayer(selectedBuildingLayer(config.buildings), beforeId);
    map.addSource("pins", pinsSource(config.pins));
    for (const layer of pinLayers(config.pins)) map.addLayer(layer);
    bindInteractions(map, config);
  });
  return map;
}
