import { lengthOf, type LonLat, type Track } from "@hikairn/engine";
import { INK, PAPER } from "../colors.ts";
import type { Feature, FeatureCollection } from "geojson";
import type {
  GeoJSONSource,
  GeoJSONSourceSpecification,
  LayerSpecification,
  Map as MapLibre,
  StyleSpecification,
} from "maplibre-gl";
import { PLACES_ZOOM } from "../zooms.ts";
import { END, START } from "./style/icons.ts";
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

/** A way that ends this close to its start is a loop, in meters. */
const LOOP = 50;
/** Signs where some ways start and end. That of the start goes over the other one. */
export const endsOf = (ways: (readonly number[])[][]) =>
  collection(
    ways.flatMap((points) => {
      const [start, end] = [points[0], points.at(-1)!];
      const isLoop = lengthOf([start, end] as LonLat[]) < LOOP;
      const signs = isLoop
        ? [[START, start] as const]
        : ([
            [END, end],
            [START, start],
          ] as const);
      return signs.map(([sign, at]) => ({ ...pointFeature(at), properties: { sign } }));
    }),
  );

const overlaySources = ["way", "ends", "cursor", "webcams"] as const;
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
    id: "ends",
    type: "symbol",
    source: "ends",
    layout: {
      "icon-image": ["get", "sign"],
      "icon-size": ["interpolate", ["linear"], ["zoom"], 5, 0.5, 11, 1],
      "icon-allow-overlap": true,
      // In the order that they are given.
      "symbol-z-order": "source",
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
