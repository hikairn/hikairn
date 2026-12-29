import type { LonLat } from "@rando/engine";
import CheapRuler from "cheap-ruler";
import type { Map as MapLibre } from "maplibre-gl";
import type { Hike } from "../data/hikes.ts";
import type { Strings } from "../i18n.ts";
import { PLACE_LAYERS } from "./style.ts";

/** How close the pointer must be, in pixels. A finger is less precise. */
const CLOSE = matchMedia("(pointer: coarse)").matches ? 20 : 10;
/** Hikes this close to a place pass by it, in metres. */
const PASSING = 60;

/** What the pointer holds on to: a place with a name or an icon, or else a point of a trail or of a hike. */
export interface Target {
  at: LonLat;
  place?: { name?: string; kind: string; altitude?: number };
  /** Those that pass there. */
  hikes: Hike[];
}

/** Title of a place, or of its kind when it has no name. */
export const titleOf = ({ name, kind }: NonNullable<Target["place"]>, t: Strings) => name ?? t.places[kind as keyof Strings["places"]];

/** The closest thing to a point of the screen, for all that points at the map or touches it. Places come first, as trails lead to them. */
export function targetAt(map: MapLibre, { x, y }: { x: number; y: number }, hikes: Hike[], locale: string): Target | null {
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

  const around = (layers: string[]) => map.queryRenderedFeatures([[x - CLOSE, y - CLOSE], [x + CLOSE, y + CLOSE]], { layers });
  const [found] = around(PLACE_LAYERS);
  if (found) {
    const { geometry, properties } = found;
    const at = geometry.type === "Point" ? geometry.coordinates as LonLat : pointer;
    const place = { name: properties[`name:${locale}`] ?? properties.name, kind: properties.subclass ?? properties.class, altitude: properties.ele };
    return { at, place, hikes: passing(at, Math.max(PASSING, reach)).map(({ hike }) => hike) };
  }

  // On a tilted view, the same length on the screen is longer on the ground ahead than on the sides.
  const ahead = reach / Math.cos((map.getPitch() * Math.PI) / 180);
  const near = passing(pointer, ahead).map(({ hike, points }) => ({ hike, points: points.filter((point) => away(point) < CLOSE) })).filter(({ points }) => points.length);
  const trails = around(["trails"]).flatMap(({ geometry }) => (geometry.type === "LineString" ? [geometry.coordinates] : geometry.type === "MultiLineString" ? geometry.coordinates : []))
    .map((line) => ruler.pointOnLine(line as LonLat[], pointer).point as LonLat).filter((point) => away(point) < CLOSE);
  const points = [...near.flatMap(({ points }) => points), ...trails];
  if (!points.length) return null;
  return { at: points.reduce((closest, point) => (away(point) < away(closest) ? point : closest)), hikes: near.map(({ hike }) => hike) };
}
