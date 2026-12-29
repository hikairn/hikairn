import type { Stop, Track } from "@rando/engine";
import type { Feature, FeatureCollection } from "geojson";
import type { GeoJSONSource, GeoJSONSourceSpecification, LayerSpecification, Map as MapLibre, StyleSpecification } from "maplibre-gl";
import type { Hike } from "../data/hikes.ts";
import { stretchesOf } from "../data/trailTile.ts";

const collection = (features: Feature[] = []): FeatureCollection => ({ type: "FeatureCollection", features });
const pointFeature = ([lon, lat]: readonly number[]): Feature => ({ type: "Feature", properties: {}, geometry: { type: "Point", coordinates: [lon, lat] } });

export const stopFeatures = (stops: Stop[]) => collection(stops.map(({ trail, index }) => pointFeature(trail.points[index])));
export const cursorFeature = (track: Track | undefined, cursor: number | null) =>
  collection(track && cursor !== null ? [pointFeature(track.points[cursor])] : []);
export const hikeFeatures = (hikes: Hike[]) =>
  collection(hikes.map(({ lines }) => ({ type: "Feature", properties: {}, geometry: { type: "MultiLineString", coordinates: lines.map(({ points }) => points) } })));
export const trackFeatures = (track?: Track) =>
  collection(track && stretchesOf(track).map(({ line, tags }) => ({ type: "Feature", properties: tags, geometry: { type: "LineString", coordinates: line } })));

/** What the user looks at. The page gives it to the map, and a new style keeps it. */
const SOURCES = ["hikes", "pointed", "track", "stops", "cursor"] as const;

/** What is empty is hidden, or the map would load as many tiles of nothing as of the rest. */
const visibilityOf = (data: unknown) => ((data as FeatureCollection).features.length ? "visible" : "none");
const sourceOf = (layer: LayerSpecification) => ("source" in layer ? (layer.source as string) : undefined);

/** Shows points or lines, once the style is there. */
export function showOverlay(map: MapLibre | null, id: (typeof SOURCES)[number], data: FeatureCollection) {
  if (!map) return;
  map.getSource<GeoJSONSource>(id)?.setData(data);
  for (const layer of map.getStyle().layers) if (sourceOf(layer) === id) map.setLayoutProperty(layer.id, "visibility", visibilityOf(data));
}

/** Gives the layers of a style what the one before was showing. */
export function withOverlay(style: StyleSpecification, previous?: StyleSpecification): StyleSpecification {
  const sources = Object.fromEntries(SOURCES.map((id) => [id, (previous?.sources[id] ?? { type: "geojson", data: collection() }) as GeoJSONSourceSpecification]));
  return {
    ...style,
    sources: { ...style.sources, ...sources },
    layers: style.layers.map((layer) => {
      const source = sources[sourceOf(layer) ?? ""];
      return source ? { ...layer, layout: { ...layer.layout, visibility: visibilityOf(source.data) } } as LayerSpecification : layer;
    }),
  };
}
