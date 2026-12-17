import { fillersUnder, partInside } from "./fillers.js";
import { allPolygons, containsPoint, highlightFeature, interiorPoint, selectBuilding } from "./layers.js";

const isHidden = (properties) => properties?.hide_3d === true || properties?.hide_3d === "true";
const EARTH_CIRCUMFERENCE_METRES = 40075016.686;

const cameraOf = (map) => {
  const { lng, lat } = map.getCenter();
  const radians = (degrees) => (degrees * Math.PI) / 180;
  const pitch = radians(map.getPitch());
  const fieldOfView = radians(map.getVerticalFieldOfView());
  const metresPerPixel = (EARTH_CIRCUMFERENCE_METRES * Math.cos(radians(lat))) / (512 * 2 ** map.getZoom());
  const distance = (map.getCanvas().clientHeight / 2 / Math.tan(fieldOfView / 2)) * metresPerPixel;
  const back = radians(map.getBearing() + 180);
  const across = distance * Math.sin(pitch);
  return [
    lng + (Math.sin(back) * across) / (111320 * Math.cos(radians(lat))),
    lat + (Math.cos(back) * across) / 110540,
    distance * Math.cos(pitch),
  ];
};
const anchorsOf = (parts) => parts.map((part) => ({ id: part.id, point: interiorPoint(part.polygon) }));

export function bindInteractions(map, { buildings }, { onSelect = () => {}, onClear = () => {} } = {}, fillers = { current: () => [] }) {
  const footprints = () => map.querySourceFeatures(buildings.source, { sourceLayer: buildings.sourceLayer });
  const firstAt = (point, layer) => map.queryRenderedFeatures(point, { layers: [layer] })[0];
  let drawn = "";
  let anchors = [];

  const draw = (parts) => {
    anchors = anchorsOf(parts);
    const bodies = parts.length > 0 ? fillersUnder(fillers.current(), parts) : [];
    const shapes = [
      ...parts,
      ...bodies.map((filler) => ({ polygon: filler.geometry.coordinates, properties: { render_height: filler.properties.render_height } })),
    ];
    const signature = shapes.map((shape) => JSON.stringify(shape.polygon)).sort().join("|");
    if (signature === drawn) return;
    drawn = signature;
    map.getSource("selected-building").setData({ type: "FeatureCollection", features: shapes.map((shape) => highlightFeature(shape)) });
  };

  const clear = () => {
    draw([]);
    onClear();
  };

  const refresh = () => {
    const features = footprints();
    for (const anchor of anchors) {
      const seed = features.find(
        (feature) => feature.id === anchor.id && !isHidden(feature.properties) && containsPoint(feature.geometry, anchor.point),
      );
      if (!seed) continue;
      const { parts } = selectBuilding(features, seed, anchor.point);
      if (parts.length > 0) draw(parts);
      return;
    }
  };

  map.on("click", (event) => {
    if (firstAt(event.point, "buildings-selected")) {
      clear();
      return;
    }
    const hit = map.queryRenderedFeatures(event.point, { layers: ["buildings-3d", "buildings-filler"] })[0];
    const features = hit ? footprints() : [];
    const target =
      hit?.layer.id === "buildings-filler"
        ? partInside(features, hit)
        : hit && { seed: hit, point: [event.lngLat.lng, event.lngLat.lat], camera: cameraOf(map) };
    const { parts, footprints: selected } = target
      ? selectBuilding(features, target.seed, target.point, target.camera)
      : { parts: [], footprints: [] };
    if (parts.length === 0) {
      clear();
      return;
    }
    draw(parts);
    const key = (polygon) => JSON.stringify(polygon[0]);
    const selectedKeys = new Set([...selected, ...parts.map((part) => part.polygon)].map(key));
    onSelect(selected, allPolygons(features).filter((polygon) => !selectedKeys.has(key(polygon))));
  });

  map.on("idle", () => {
    if (anchors.length > 0) refresh();
  });

  for (const layer of ["buildings-3d", "buildings-filler", "buildings-selected"]) {
    map.on("mouseenter", layer, () => {
      map.getCanvas().style.cursor = "pointer";
    });
    map.on("mouseleave", layer, () => {
      map.getCanvas().style.cursor = "";
    });
  }

  return { clear };
}
