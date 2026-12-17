import { Map, NavigationControl, setWorkerUrl } from "maplibre-gl";
import workerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?url";
import "maplibre-gl/dist/maplibre-gl.css";
import { mapConfig } from "../config/map.js";
import { bindFillers, fillerLayer, fillerSource } from "./fillers.js";
import { bindInteractions } from "./interactions.js";
import {
  buildingLayer,
  emptyImage,
  filteredBuildingLayer,
  filteredBuildingSource,
  labelLayerId,
  selectedBuildingLayer,
  selectedPatternLayer,
  selectedBuildingSource,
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
    maxPitch: config.maxPitch,
    attributionControl: { compact: true },
  });
  map.setMissingStyleImageResolver((id) => {
    if (!map.hasImage(id)) map.addImage(id, emptyImage());
  });
  map.addControl(new NavigationControl({ visualizePitch: true }), "top-right");
  const ready = new Promise((resolve) => {
    map.on("load", () => {
      const attribution = map.getContainer().querySelector(".maplibregl-ctrl-attrib");
      attribution?.removeAttribute("open");
      attribution?.classList.remove("maplibregl-compact-show");
      const beforeId = labelLayerId(map.getStyle().layers);
      map.addSource("filtered-buildings", filteredBuildingSource());
      map.addLayer(filteredBuildingLayer(config.buildings), beforeId);
      map.addSource("selected-building", selectedBuildingSource());
      map.addLayer(selectedBuildingLayer(config.buildings), beforeId);
      map.addLayer(selectedPatternLayer(config.buildings), beforeId);
      map.addLayer(buildingLayer(config.buildings), beforeId);
      map.addSource("building-fillers", fillerSource());
      map.addLayer(fillerLayer(config.buildings), beforeId);
      const fillers = bindFillers(map, config.buildings);
      resolve(bindInteractions(map, config, handlers, fillers));
    });
  });
  return { map, ready };
}
