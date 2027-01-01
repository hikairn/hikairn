import { isSame, type LonLat, type Position, radians, rulerAt } from "@hikairn/engine";
import type { Map as MapLibre } from "maplibre-gl";
import type { Hike } from "../data/hikes.ts";
import type { Webcam } from "../data/webcams.ts";
import type { Strings } from "../i18n.ts";
import { isPlanning } from "../planning.ts";
import type { State } from "../store.ts";
import { isShown } from "./fading.ts";
import { kindOf, PLACE_LAYERS } from "./style/index.ts";
import type { TrailLayer } from "./trails/TrailLayer.ts";

/** How close a mouse and a finger must be, in pixels. */
const [MOUSE, FINGER] = [10, 20];
const CLOSE = matchMedia("(pointer: coarse)").matches ? FINGER : MOUSE;
/** Radius of the disc of a stop, whose edge attracts from as far as the rest. */
const STOP = 14;
/** Hikes this close to a place pass by it, in meters. */
const PASSING = 60;

/** Where the pointer is on the screen. */
type Pointer = { x: number; y: number };

/**
 * What the pointer holds on to: a place with a name or an icon, or else a point of a trail or of a
 * hike.
 */
export interface Target {
  at: LonLat;
  place?: { name?: string; kind: string; altitude?: number };
  /** Those that pass there. */
  hikes: Hike[];
  /** Those that the pointer touches, as several often share a mast. */
  webcams?: Webcam[];
  /** When someone was there, if it is their position. */
  time?: number;
  /** Whether it is on a way that the map draws. */
  way?: boolean;
  /** Whether it is a stop of the route, to come back to. */
  stop?: boolean;
}

/** Title of a place, or of its kind when it has no name. */
export const titleOf = ({ name, kind }: NonNullable<Target["place"]>, t: Strings) =>
  name ?? t.places[kind as keyof Strings["places"]];

/** Distance on the screen from the pointer to a place. */
const awayFrom =
  (map: MapLibre, { x, y }: Pointer) =>
  (place: LonLat) => {
    const seen = map.project(place);
    return Math.hypot(seen.x - x, seen.y - y);
  };
const closest = <T>(all: T[], away: (one: T) => number) =>
  all.reduce((best, one) => (away(one) < away(best) ? one : best));

/** The closest of some stops, when the pointer is on it or beside it. */
export function stopAt(map: MapLibre, pointer: Pointer, stops: LonLat[]) {
  const away = awayFrom(map, pointer);
  const near = stops.filter((stop) => away(stop) < STOP + CLOSE);
  return near.length ? closest(near, away) : null;
}

/** The line that is touched among some, or -1. */
export function lineAt(map: MapLibre, pointer: Pointer, lines: (readonly Position[])[]) {
  const place = map.unproject([pointer.x, pointer.y]).toArray() as LonLat;
  const ruler = rulerAt(place);
  const away = awayFrom(map, pointer);
  return lines.findIndex(
    (line) =>
      line.length > 1 &&
      away(ruler.pointOnLine(line as unknown as LonLat[], place).point as LonLat) < CLOSE,
  );
}

/** The walk that is touched among those that show together. */
export const walkAt = (map: MapLibre, pointer: Pointer, walks: State["walks"]) => {
  const lines = walks.flatMap(({ hike, parts }) => parts.map((line) => ({ hike, line })));
  return lines[
    lineAt(
      map,
      pointer,
      lines.map(({ line }) => line),
    )
  ]?.hike;
};

/**
 * What the pointer holds on to, for all that points at the map or touches it. The rule is the same
 * for everything: it attracts from as far around what is drawn, to its own exact point. What is
 * drawn above comes first: stops, then the position of the user, then places, then ways.
 */
export function targetAt(
  map: MapLibre,
  { x, y }: Pointer,
  trails: TrailLayer,
  state: State,
  locale: string,
): Target | null {
  const { hikes: known, route, position: own } = state;
  const stops = isPlanning(state) ? (route?.stops ?? []) : [];
  // Those seen last are still known from afar, where the map no longer shows them.
  const hikes = (isShown(map.getZoom()) && known) || [];
  // The route is already at its last stop.
  const away = awayFrom(map, { x, y });
  const stop = stopAt(
    map,
    { x, y },
    stops.filter((stop) => !isSame(stop, stops.at(-1)!)),
  );
  if (stop) return { at: stop, hikes: [], stop: true };
  if (own && away(own.at) < CLOSE) return { ...own, hikes: [] };
  const [pointer, beside] = [x, x + CLOSE].map(
    (column) => map.unproject([column, y]).toArray() as LonLat,
  );
  const ruler = rulerAt(pointer);
  const reach = ruler.distance(pointer, beside);
  const passing = (place: LonLat, within: number) =>
    hikes.flatMap((hike) => {
      const points = hike.lines
        .filter(({ bounds }) => ruler.insideBBox(place, ruler.bufferBBox(bounds, within)))
        .map(({ points }) => ruler.pointOnLine(points, place).point as LonLat)
        .filter((point) => ruler.distance(point, place) < within);
      return points.length ? [{ hike, points }] : [];
    });

  const found = map
    .queryRenderedFeatures(
      [
        [x - CLOSE, y - CLOSE],
        [x + CLOSE, y + CLOSE],
      ],
      { layers: PLACE_LAYERS },
    )
    .map(({ geometry, properties }) =>
      // A long lake is a line, with its name at the start.
      ({
        properties,
        at: ("coordinates" in geometry
          ? geometry.coordinates.flat(Infinity).slice(0, 2)
          : pointer) as LonLat,
      }),
    );
  if (found.length) {
    const { at, properties } = closest(found, ({ at }) => away(at));
    const place = {
      name: properties[`name:${locale}`] ?? properties.name,
      kind: kindOf(properties),
      altitude: properties.ele,
    };
    const webcams = [
      ...new Map(
        found.flatMap(({ properties: { name, url } }) =>
          url ? [[url, { name, url }] as const] : [],
        ),
      ).values(),
    ];
    return {
      at,
      place,
      webcams,
      hikes: passing(at, Math.max(PASSING, reach)).map(({ hike }) => hike),
    };
  }

  // On a tilted view, the same length on the screen is longer on the ground ahead than on the
  // sides.
  const ahead = reach / Math.cos(radians(map.getPitch()));
  const near = passing(pointer, ahead)
    .map(({ hike, points }) => ({ hike, points: points.filter((point) => away(point) < CLOSE) }))
    .filter(({ points }) => points.length);
  const trail = trails.nearest(pointer, ahead, { x, y }, CLOSE);
  const points = [
    ...near.flatMap(({ points }) => points),
    ...(trail && away(trail) < CLOSE ? [trail] : []),
  ];
  if (!points.length) return null;
  return { at: closest(points, away), way: true, hikes: near.map(({ hike }) => hike) };
}
