import { distancesOf, type Stop, type Track } from "@rando/engine";
import type { Feature, FeatureCollection } from "geojson";
import type { LayerSpecification, StyleSpecification } from "maplibre-gl";
import { type ColourMode, colourOf, levelAt, runs } from "../colours.ts";
import { TRAIL_ZOOM } from "../store.ts";

const collection = (features: Feature[] = []): FeatureCollection => ({ type: "FeatureCollection", features });
const position = ([lon, lat]: readonly number[]) => [lon, lat];

function line(track: Track, from: number, to: number, properties: Feature["properties"]): Feature {
  const coordinates = track.points.slice(from, to + 1).map(position);
  return { type: "Feature", properties, geometry: { type: "LineString", coordinates } };
}

const pointFeature = (point: readonly number[]): Feature =>
  ({ type: "Feature", properties: {}, geometry: { type: "Point", coordinates: position(point) } });

export function trackFeatures(track: Track | undefined, colour: ColourMode): FeatureCollection {
  if (!track) return collection();
  const distances = distancesOf(track);
  return collection(runs(track.grade.length, (i) => levelAt(track, i, colour, distances))
    .map(({ from, to, key }) => line(track, from, to, { colour: colourOf(key) })));
}

export const stopFeatures = (stops: Stop[]) => collection(stops.map(({ trail, index }) => pointFeature(trail.points[index])));
export const cursorFeature = (track: Track | undefined, cursor: number | null) =>
  collection(track && cursor !== null ? [pointFeature(track.points[cursor])] : []);

export const overlaySources = ["track", "stops", "cursor"] as const;

const rounded = { "line-cap": "round", "line-join": "round" } as const;
const circle = (id: string, radius: number, fill: string, ring: string): LayerSpecification => ({
  id, type: "circle", source: id,
  paint: {
    "circle-radius": radius, "circle-color": fill, "circle-stroke-color": ring, "circle-stroke-width": 3,
    "circle-pitch-alignment": "map",
  },
});

const overlayLayers: LayerSpecification[] = [
  // Closer, the trail layer draws the route over the relief.
  { id: "track-edge", type: "line", source: "track", maxzoom: TRAIL_ZOOM, layout: rounded, paint: { "line-color": "#ffffff", "line-width": 9 } },
  { id: "track", type: "line", source: "track", maxzoom: TRAIL_ZOOM, layout: rounded, paint: { "line-color": ["get", "colour"], "line-width": 5.5 } },
  circle("stops", 6, "#ffffff", "#1c1e1d"),
  circle("cursor", 7, "#1c1e1d", "#ffffff"),
];

/** Adds the route under the labels, keeping what the previous style was showing. */
export function withOverlay(style: StyleSpecification, previous?: StyleSpecification): StyleSpecification {
  const labels = style.layers.findIndex(({ id }) => id === "lake-name");
  const sources = overlaySources.map((id) => [id, previous?.sources[id] ?? { type: "geojson", data: collection() }]);
  return {
    ...style,
    sources: { ...style.sources, ...Object.fromEntries(sources) },
    layers: [...style.layers.slice(0, labels), ...overlayLayers, ...style.layers.slice(labels)],
  };
}
