import { fillersUnder, partInside } from "./fillers.js";
import { bandSlices } from "./bands.js";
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

const NEARBY_METRES = [4, 8];

export function nearbyPoints([lng, lat]) {
  const metresPerLng = 111320 * Math.cos((lat * Math.PI) / 180);
  const around = NEARBY_METRES.flatMap((metres) =>
    [0, 45, 90, 135, 180, 225, 270, 315].map((degrees) => {
      const angle = (degrees * Math.PI) / 180;
      return [lng + (Math.sin(angle) * metres) / metresPerLng, lat + (Math.cos(angle) * metres) / 110540];
    }),
  );
  return [[lng, lat], ...around];
}

const SLICE_GAP = 0.4;

export function paint(feature, colour, range = null) {
  if (!Array.isArray(colour)) {
    if (colour) feature.properties.color = colour;
    return [feature];
  }
  const low = feature.properties.render_min_height;
  const high = feature.properties.render_height;
  const slices = bandSlices(colour, range?.min ?? low, range?.max ?? high)
    .map((slice) => ({ ...slice, min: Math.max(slice.min, low), max: Math.min(slice.max, high) }))
    .filter((slice) => slice.max > slice.min);
  return slices.map((slice, index) => ({
    ...feature,
    properties: {
      render_min_height: slice.min,
      render_height: index === slices.length - 1 ? slice.max : Math.max(slice.min, slice.max - SLICE_GAP),
      color: slice.color,
    },
  }));
}

export function heightRange(features) {
  return {
    min: Math.min(...features.map((feature) => feature.properties.render_min_height)),
    max: Math.max(...features.map((feature) => feature.properties.render_height)),
  };
}

const anchorsOf = (parts) => parts.map((part) => ({ id: part.id, point: interiorPoint(part.polygon) }));

export function bindInteractions(map, { buildings }, { onSelect = () => {}, onClear = () => {} } = {}, fillers = { current: () => [] }) {
  const footprints = () => map.querySourceFeatures(buildings.source, { sourceLayer: buildings.sourceLayer });
  const firstAt = (point, layer) => map.queryRenderedFeatures(point, { layers: [layer] })[0];
  let drawn = "";
  let anchors = [];
  let colour = null;
  let lastParts = [];

  const draw = (parts) => {
    anchors = anchorsOf(parts);
    lastParts = parts;
    const bodies = parts.length > 0 ? fillersUnder(fillers.current(), parts) : [];
    const shapes = [
      ...parts,
      ...bodies.map((filler) => ({ polygon: filler.geometry.coordinates, properties: { render_height: filler.properties.render_height, render_min_height: filler.properties.render_min_height ?? 0 } })),
    ];
    const signature = `${JSON.stringify(colour)}|${shapes.map((shape) => JSON.stringify(shape.polygon)).sort().join("|")}`;
    if (signature === drawn) return;
    drawn = signature;
    const outlines = shapes.map((shape) => highlightFeature(shape));
    const range = outlines.length > 0 ? heightRange(outlines) : null;
    const features = outlines.flatMap((outline) => paint(outline, colour, range));
    map.getSource("selected-building").setData({ type: "FeatureCollection", features });
  };

  const setColour = (value) => {
    colour = value;
    draw(lastParts);
  };

  const clear = () => {
    colour = null;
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

  const choose = (features, target) => {
    const { parts, footprints: selected } = target
      ? selectBuilding(features, target.seed, target.point, target.camera)
      : { parts: [], footprints: [] };
    if (parts.length === 0) return false;
    draw(parts);
    const key = (polygon) => JSON.stringify(polygon[0]);
    const selectedKeys = new Set([...selected, ...parts.map((part) => part.polygon)].map(key));
    const height = Math.max(0, ...parts.map((part) => part.properties?.render_height ?? 0));
    onSelect(selected, allPolygons(features).filter((polygon) => !selectedKeys.has(key(polygon))), height);
    return true;
  };

  const targetAt = (features, point) => {
    const seed = features.find((feature) => !isHidden(feature.properties) && containsPoint(feature.geometry, point));
    if (seed) return { seed, point };
    const filler = fillers.current().find((candidate) => containsPoint(candidate.geometry, point));
    return filler ? partInside(features, filler) : undefined;
  };

  const selectAt = (point) => {
    const features = footprints();
    for (const candidate of nearbyPoints(point)) {
      const target = targetAt(features, candidate);
      if (target) return choose(features, target);
    }
    return false;
  };

  map.on("click", (event) => {
    if (firstAt(event.point, "buildings-selected")) {
      clear();
      return;
    }
    const hit = map.queryRenderedFeatures(event.point, { layers: ["buildings-3d", "buildings-shop", "buildings-filler"] })[0];
    const features = hit ? footprints() : [];
    const target =
      hit?.layer.id === "buildings-filler"
        ? partInside(features, hit)
        : hit && { seed: hit, point: [event.lngLat.lng, event.lngLat.lat], camera: cameraOf(map) };
    if (!choose(features, target)) clear();
  });

  map.on("idle", () => {
    if (anchors.length > 0) refresh();
  });

  for (const layer of ["buildings-3d", "buildings-shop", "buildings-filler", "buildings-selected"]) {
    map.on("mouseenter", layer, () => {
      map.getCanvas().style.cursor = "pointer";
    });
    map.on("mouseleave", layer, () => {
      map.getCanvas().style.cursor = "";
    });
  }

  return { clear, selectAt, setColour };
}
