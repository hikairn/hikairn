import type { Track } from "@hikairn/engine";
import { INK, PAPER } from "../colors.ts";
import type { Feature, FeatureCollection } from "geojson";
import type { GeoJSONSource, GeoJSONSourceSpecification, LayerSpecification, Map as MapLibre, StyleSpecification } from "maplibre-gl";
import { FIRST_ZOOM, WEBCAMS_ZOOM } from "../zooms.ts";
import { placedBetween } from "./fading.ts";

export const collection = (features: Feature[] = []): FeatureCollection => ({ type: "FeatureCollection", features });
const position = ([lon, lat]: readonly number[]) => [lon, lat];

const pointFeature = (point: readonly number[]): Feature =>
  ({ type: "Feature", properties: {}, geometry: { type: "Point", coordinates: position(point) } });

export const wayFeature = (track: Track | undefined) =>
  collection(track ? [{ type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: track.points.map(position) } }] : []);
export const cursorFeature = (track: Track | undefined, cursor: number | null) =>
  collection(track && cursor !== null ? [pointFeature(track.points[cursor])] : []);

const overlaySources = ["way", "cursor", "webcams"] as const;
/** Points, or the address of a file of them. */
type Data = FeatureCollection | string;
/** What is empty is hidden, or the map would load as many tiles of nothing as of the rest. */
const visibilityOf = (data: Data) => (typeof data === "string" || data.features.length ? "visible" : "none");

/** The icons of the map already have an arrow, small and gray, so this one has a name of its own. */
const ARROW = "way-arrow";
/** Size of the picture of an arrow, in pixels, for screens with two of them per point. */
const ARROW_SIZE = 32;

/** Draws the arrow when a style asks for it, as each one comes without the pictures of the last. */
export function drawArrow(map: MapLibre) {
  map.on("styleimagemissing", ({ id }) => {
    if (id !== ARROW) return;
    const context = new OffscreenCanvas(ARROW_SIZE, ARROW_SIZE).getContext("2d")!;
    context.lineCap = context.lineJoin = "round";
    for (const [color, width] of [[INK, 11], [PAPER, 5]] as const) {
      context.strokeStyle = color;
      context.lineWidth = width;
      context.stroke(new Path2D("M12 8L20 16L12 24"));
    }
    map.addImage(ARROW, context.getImageData(0, 0, ARROW_SIZE, ARROW_SIZE), { pixelRatio: 2 });
  });
}

const webcams = placedBetween(WEBCAMS_ZOOM);

/** Each one has the name of its source. */
const overlayLayers: LayerSpecification[] = [
  {
    id: "way", type: "symbol", source: "way",
    layout: { "symbol-placement": "line", "symbol-spacing": 80, "icon-image": ARROW, "icon-allow-overlap": true, "icon-ignore-placement": true, "icon-padding": 0 },
  },
  {
    id: "cursor", type: "circle", source: "cursor",
    paint: {
      "circle-radius": 7, "circle-color": INK, "circle-stroke-color": PAPER, "circle-stroke-width": 3,
      "circle-pitch-alignment": "map",
    },
  },
  {
    id: "webcams", type: "symbol", source: "webcams", ...webcams.zooms,
    // From further away, they leave room for names and for each other.
    layout: { "icon-image": "attraction_11", "icon-overlap": ["step", ["zoom"], "never", FIRST_ZOOM, "always"] },
    paint: { "icon-opacity": webcams.opacity },
  },
];

/** Shows points of the route, or the webcams, once the style is there. */
export function showOverlay(map: MapLibre | null, id: (typeof overlaySources)[number], data: Data) {
  if (!map) return;
  map.getSource<GeoJSONSource>(id)?.setData(data);
  if (map.getLayer(id)) map.setLayoutProperty(id, "visibility", visibilityOf(data));
}

/** Adds these points under the labels, keeping what the previous style was showing. */
export function withOverlay(style: StyleSpecification, previous?: StyleSpecification): StyleSpecification {
  const labels = style.layers.findIndex(({ id }) => id === "lake-name");
  const sources = Object.fromEntries(overlaySources.map((id) => [id, (previous?.sources[id] ?? { type: "geojson", data: collection() }) as GeoJSONSourceSpecification]));
  const layers = overlayLayers.map((layer) => ({ ...layer, layout: { ...layer.layout, visibility: visibilityOf(sources[(layer as { source: string }).source].data as Data) } }) as LayerSpecification);
  return {
    ...style,
    sources: { ...style.sources, ...sources },
    layers: [...style.layers.slice(0, labels), ...layers, ...style.layers.slice(labels)],
  };
}
