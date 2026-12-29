import type { Stop, Track } from "@rando/engine";
import type { Feature, FeatureCollection } from "geojson";
import type { GeoJSONSource, GeoJSONSourceSpecification, LayerSpecification, Map as MapLibre, StyleSpecification } from "maplibre-gl";

const collection = (features: Feature[] = []): FeatureCollection => ({ type: "FeatureCollection", features });
const position = ([lon, lat]: readonly number[]) => [lon, lat];

const pointFeature = (point: readonly number[]): Feature =>
  ({ type: "Feature", properties: {}, geometry: { type: "Point", coordinates: position(point) } });

export const stopFeatures = (stops: Stop[]) => collection(stops.map(({ trail, index }) => pointFeature(trail.points[index])));
export const cursorFeature = (track: Track | undefined, cursor: number | null) =>
  collection(track && cursor !== null ? [pointFeature(track.points[cursor])] : []);

const overlaySources = ["stops", "cursor"] as const;
/** What is empty is hidden, or the map would load as many tiles of nothing as of the rest. */
const visibilityOf = (data: unknown) => ((data as FeatureCollection).features.length ? "visible" : "none");

const circle = (id: string, radius: number, fill: string, ring: string): LayerSpecification => ({
  id, type: "circle", source: id,
  paint: {
    "circle-radius": radius, "circle-color": fill, "circle-stroke-color": ring, "circle-stroke-width": 3,
    "circle-pitch-alignment": "map",
  },
});

const overlayLayers: LayerSpecification[] = [
  circle("stops", 6, "#ffffff", "#1c1e1d"),
  circle("cursor", 7, "#1c1e1d", "#ffffff"),
];

/** Shows points of the route, once the style is there. */
export function showOverlay(map: MapLibre | null, id: (typeof overlaySources)[number], data: FeatureCollection) {
  if (!map) return;
  map.getSource<GeoJSONSource>(id)?.setData(data);
  for (const layer of overlayLayers) if ("source" in layer && layer.source === id && map.getLayer(layer.id)) map.setLayoutProperty(layer.id, "visibility", visibilityOf(data));
}

/** Adds these points under the labels, keeping what the previous style was showing. */
export function withOverlay(style: StyleSpecification, previous?: StyleSpecification): StyleSpecification {
  const labels = style.layers.findIndex(({ id }) => id === "lake-name");
  const sources = Object.fromEntries(overlaySources.map((id) => [id, (previous?.sources[id] ?? { type: "geojson", data: collection() }) as GeoJSONSourceSpecification]));
  const layers = overlayLayers.map((layer) => ({ ...layer, layout: { ...layer.layout, visibility: visibilityOf("source" in layer && sources[layer.source as string].data) } }) as LayerSpecification);
  return {
    ...style,
    sources: { ...style.sources, ...sources },
    layers: [...style.layers.slice(0, labels), ...layers, ...style.layers.slice(labels)],
  };
}
