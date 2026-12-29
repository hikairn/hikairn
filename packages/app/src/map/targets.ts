import type { LonLat, Track } from "@hikairn/engine";
import CheapRuler from "cheap-ruler";
import type { Map as MapLibre } from "maplibre-gl";
import type { Hike } from "../data/hikes.ts";
import type { Strings } from "../i18n.ts";
import { PLACE_LAYERS } from "./style.ts";
import type { TrailLayer } from "./trails/TrailLayer.ts";

/** How close the pointer must be, in pixels. A finger is less precise. */
const CLOSE = matchMedia("(pointer: coarse)").matches ? 20 : 10;
/** Radius of the disc of a stop, whose edge attracts from as far as the rest. */
const STOP = 14;
/** Hikes this close to a place pass by it, in metres. */
const PASSING = 60;

/** What the pointer holds on to: a place with a name or an icon, or else a point of a trail or of a hike. */
export interface Target {
  at: LonLat;
  place?: { name?: string; kind: string; altitude?: number };
  /** Those that pass there. */
  hikes: Hike[];
  /** Whether it is a stop of the route, to come back to. */
  stop?: boolean;
}

/** Title of a place, or of its kind when it has no name. */
export const titleOf = ({ name, kind }: NonNullable<Target["place"]>, t: Strings) => name ?? t.places[kind as keyof Strings["places"]];

/** The closest of some stops, when the pointer is on it or beside it. */
export function stopAt(map: MapLibre, { x, y }: { x: number; y: number }, stops: LonLat[]) {
  const away = (stop: LonLat) => {
    const seen = map.project(stop);
    return Math.hypot(seen.x - x, seen.y - y);
  };
  return stops.filter((stop) => away(stop) < STOP + CLOSE).sort((a, b) => away(a) - away(b))[0];
}

/** The leg of a route that is touched, or -1. */
export function legAt(map: MapLibre, { x, y }: { x: number; y: number }, legs: Track[]) {
  const place = map.unproject([x, y]).toArray() as LonLat;
  const ruler = new CheapRuler(place[1], "meters");
  return legs.findIndex(({ points }) => {
    const seen = map.project(ruler.pointOnLine(points as unknown as LonLat[], place).point as LonLat);
    return Math.hypot(seen.x - x, seen.y - y) < CLOSE;
  });
}

/** The closest thing to a point of the screen, for all that points at the map or touches it. Stops come first, then places, as trails lead to them. */
export function targetAt(map: MapLibre, { x, y }: { x: number; y: number }, trails: TrailLayer, hikes: Hike[], stops: LonLat[], locale: string): Target | null {
  // The route is already at its last stop.
  const stop = stopAt(map, { x, y }, stops.filter((stop) => stop.join() !== stops.at(-1)!.join()));
  if (stop) return { at: stop, hikes: [], stop: true };
  const [pointer, beside] = [x, x + CLOSE].map((column) => map.unproject([column, y]).toArray() as LonLat);
  const ruler = new CheapRuler(pointer[1], "meters");
  const reach = ruler.distance(pointer, beside);
  const away = (place: LonLat) => {
    const seen = map.project(place);
    return Math.hypot(seen.x - x, seen.y - y);
  };
  const passing = (place: LonLat, within: number) => hikes.flatMap((hike) => {
    const points = hike.lines.filter(({ bounds }) => ruler.insideBBox(place, ruler.bufferBBox(bounds, within)))
      .map(({ points }) => ruler.pointOnLine(points, place).point as LonLat).filter((point) => ruler.distance(point, place) < within);
    return points.length ? [{ hike, points }] : [];
  });

  const [found] = map.queryRenderedFeatures([[x - CLOSE, y - CLOSE], [x + CLOSE, y + CLOSE]], { layers: PLACE_LAYERS });
  if (found) {
    const { geometry, properties } = found;
    const at = geometry.type === "Point" ? geometry.coordinates as LonLat : pointer;
    const place = { name: properties[`name:${locale}`] ?? properties.name, kind: properties.subclass ?? properties.class, altitude: properties.ele };
    return { at, place, hikes: passing(at, Math.max(PASSING, reach)).map(({ hike }) => hike) };
  }

  // On a tilted view, the same length on the screen is longer on the ground ahead than on the sides.
  const ahead = reach / Math.cos((map.getPitch() * Math.PI) / 180);
  const near = passing(pointer, ahead).map(({ hike, points }) => ({ hike, points: points.filter((point) => away(point) < CLOSE) })).filter(({ points }) => points.length);
  const trail = trails.nearest(pointer, ahead, { x, y }, CLOSE);
  const points = [...near.flatMap(({ points }) => points), ...(trail && away(trail) < CLOSE ? [trail] : [])];
  if (!points.length) return null;
  return { at: points.reduce((closest, point) => (away(point) < away(closest) ? point : closest)), hikes: near.map(({ hike }) => hike) };
}
