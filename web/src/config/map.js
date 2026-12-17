export const mapConfig = {
  style: "https://tiles.openfreemap.org/styles/dark",
  center: [174.765, -36.848],
  zoom: 15.5,
  pitch: 60,
  bearing: -17,
  maxPitch: 75,
  focusZoom: 17,
  mobileMinZoom: 15,
  buildings: {
    source: "openmaptiles",
    sourceLayer: "building",
    color: "#34343a",
    selectedColor: "#1e90ff",
    opacity: 0.7,
    minZoom: 14,
  },
  places: {
    url: "/data/pins/auckland_cbd.geojson",
    toleranceMetres: 8,
  },
};
