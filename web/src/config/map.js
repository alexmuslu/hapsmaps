export const mapConfig = {
  style: "https://tiles.openfreemap.org/styles/dark",
  center: [174.765, -36.848],
  zoom: 15.5,
  pitch: 60,
  bearing: -17,
  maxPitch: 75,
  buildings: {
    source: "openmaptiles",
    sourceLayer: "building",
    color: "#34343a",
    selectedColor: "#1e90ff",
    opacity: 0.7,
    minZoom: 14,
  },
  pins: {
    url: "/data/pins/auckland_cbd.geojson",
    clusterMaxZoom: 16,
    clusterRadius: 48,
    color: "#4fd1c5",
    outline: "#111114",
    font: "Noto Sans Regular",
  },
};
