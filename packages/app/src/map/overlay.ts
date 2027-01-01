import type { LonLat, Track } from "@hikairn/engine";
import { colorOf, INK, PAPER } from "../colors.ts";
import type { Feature, FeatureCollection } from "geojson";
import type {
  GeoJSONSource,
  GeoJSONSourceSpecification,
  LayerSpecification,
  Map as MapLibre,
  StyleSpecification,
} from "maplibre-gl";
import { PLACES_ZOOM } from "../zooms.ts";
import { ARROW, PLACE_ICON, PLACE_SIZE } from "./style/index.ts";

export const collection = (features: Feature[] = []): FeatureCollection => ({
  type: "FeatureCollection",
  features,
});
const position = ([lon, lat]: readonly number[]) => [lon, lat];

const pointFeature = (point: readonly number[]): Feature => ({
  type: "Feature",
  properties: {},
  geometry: { type: "Point", coordinates: position(point) },
});

export const wayFeature = (track: Track | undefined) =>
  collection(
    track
      ? [
          {
            type: "Feature",
            properties: {},
            geometry: { type: "LineString", coordinates: track.points.map(position) },
          },
        ]
      : [],
  );
export const cursorFeature = (track: Track | undefined, cursor: number | null) =>
  collection(track && cursor !== null ? [pointFeature(track.points[cursor])] : []);

/**
 * Where walks start, in the color of their grade. It tells where they are from so far that their
 * lines are too small.
 */
export const startsOf = (walks: { parts: LonLat[][]; grade: number | null }[]) =>
  collection(
    walks.map(({ parts: [[start]], grade }) => ({
      ...pointFeature(start),
      properties: { color: colorOf((grade ?? 0) - 1) },
    })),
  );

const overlaySources = ["way", "starts", "cursor", "webcams"] as const;
/** Points, or the address of a file of them. */
type Data = FeatureCollection | string;
/** What is empty is hidden, or the map would load as many tiles of nothing as of the rest. */
const visibilityOf = (data: Data) =>
  typeof data === "string" || data.features.length ? "visible" : "none";

/** Each one has the name of its source. */
const overlayLayers: LayerSpecification[] = [
  {
    id: "way",
    type: "symbol",
    source: "way",
    layout: {
      "symbol-placement": "line",
      "symbol-spacing": 80,
      "icon-image": ARROW,
      "icon-allow-overlap": true,
      "icon-ignore-placement": true,
      "icon-padding": 0,
    },
  },
  {
    id: "starts",
    type: "circle",
    source: "starts",
    paint: {
      "circle-radius": 6,
      "circle-color": ["get", "color"],
      "circle-stroke-color": PAPER,
      "circle-stroke-width": 2,
      "circle-pitch-alignment": "map",
    },
  },
  {
    id: "cursor",
    type: "circle",
    source: "cursor",
    paint: {
      "circle-radius": 7,
      "circle-color": INK,
      "circle-stroke-color": PAPER,
      "circle-stroke-width": 3,
      "circle-pitch-alignment": "map",
    },
  },
  {
    id: "webcams",
    type: "symbol",
    source: "webcams",
    minzoom: PLACES_ZOOM,
    layout: { "icon-image": `${PLACE_ICON}webcam`, "icon-size": PLACE_SIZE },
  },
];

/** Shows points of the route, or the webcams, once the style is there. */
export function showOverlay(map: MapLibre | null, id: (typeof overlaySources)[number], data: Data) {
  if (!map) return;
  map.getSource<GeoJSONSource>(id)?.setData(data);
  if (map.getLayer(id)) map.setLayoutProperty(id, "visibility", visibilityOf(data));
}

/** Adds these points under the labels, keeping what the previous style was showing. */
export function withOverlay(
  style: StyleSpecification,
  previous?: StyleSpecification,
): StyleSpecification {
  const labels = style.layers.findIndex(({ id }) => id === "lake-name");
  const sources = Object.fromEntries(
    overlaySources.map((id) => [
      id,
      (previous?.sources[id] ?? {
        type: "geojson",
        data: collection(),
      }) as GeoJSONSourceSpecification,
    ]),
  );
  const layers = overlayLayers.map(
    (layer) =>
      ({
        ...layer,
        layout: { ...layer.layout, visibility: visibilityOf(sources[layer.id].data as Data) },
      }) as LayerSpecification,
  );
  return {
    ...style,
    sources: { ...style.sources, ...sources },
    layers: [...style.layers.slice(0, labels), ...layers, ...style.layers.slice(labels)],
  };
}
