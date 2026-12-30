import { clamp, exposureAt, findRoute, fromTile, type LonLat, ORIGIN, type RouteResult, rulerAt, segmentAt, toTile, TrailIndex, worldMetres, YES } from "@hikairn/engine";
import { once } from "./fetch.ts";
import { TRAIL_TILES_ZOOM } from "./sources.ts";
import { rateTile } from "./trails.ts";

/** Furthest a stop can be from a trail, in metres. */
const SNAP = 300;
/** How far on both sides of a straight line trails are searched: a share of its length, within bounds in metres. */
const ASIDE = 0.25;
const [LEAST_ASIDE, MOST_ASIDE] = [1000, 5000];
/** What the search is widened by when nothing suits closer. */
const WIDER = 2.5;
/** Legs remembered, so that only those that change are worked out. */
const KEPT = 200;

/** Places whose trails are remembered as an index, for the stop that is being moved. Those of long legs are heavy. */
const INDEXES = 4;

const indexOf = once(async (...tiles: [x: number, y: number][]) => new TrailIndex((await Promise.all(tiles.map(([x, y]) => rateTile(x, y)))).flat()), INDEXES);
const trailsNear = (line: LonLat[], within: number) => indexOf(...tilesAlong(line, within));

/** Tiles within some metres of a line with one or two points. */
function tilesAlong(line: LonLat[], within: number) {
  const ruler = rulerAt(line[0]);
  const places = line.map((point) => toTile(point, TRAIL_TILES_ZOOM));
  const size = worldMetres(line[0][1]) / 2 ** TRAIL_TILES_ZOOM;
  const [columns, rows] = [0, 1].map((axis) => {
    const values = places.map((place) => place[axis]);
    return [Math.floor(Math.min(...values) - within / size), Math.floor(Math.max(...values) + within / size)];
  });
  const tiles: [x: number, y: number][] = [];
  for (let x = columns[0]; x <= columns[1]; x++) for (let y = rows[0]; y <= rows[1]; y++) {
    const middle = fromTile([x + 0.5, y + 0.5], TRAIL_TILES_ZOOM);
    const closest = line.length > 1 ? ruler.pointOnLine(line, middle).point : line[0];
    if (ruler.distance(closest, middle) < within + size * Math.SQRT1_2) tiles.push([x, y]);
  }
  return tiles;
}

/** The closest point from which a route can leave, if any. */
export async function wayNear(point: LonLat): Promise<LonLat | null> {
  const stop = (await trailsNear([point], SNAP)).nearestWayOut(point, SNAP);
  if (!stop) return null;
  const [lon, lat] = stop.trail.points[stop.index];
  return [lon, lat];
}

/** What is known of the closest trail within some metres, if any. */
export async function describeTrail(point: LonLat, within: number) {
  const stop = (await trailsNear([point], within)).nearest(point, within);
  if (!stop) return null;
  const { trail } = stop;
  const segment = segmentAt(trail, stop.index);
  return {
    name: trail.name, grade: +trail.grade[segment], estimated: trail.source[segment] === ORIGIN.estimated,
    exposure: exposureAt(trail, segment), atLeast: trail.coarse[segment] === YES,
  };
}

/** Shortest way between two stops within the limits. The search goes further aside when nothing suits. */
export const findLeg = once(async (fromLon: number, fromLat: number, toLon: number, toLat: number, grade: number, exposure: number): Promise<RouteResult> => {
  const line: LonLat[] = [[fromLon, fromLat], [toLon, toLat]];
  const aside = clamp(rulerAt(line[0]).distance(line[0], line[1]) * ASIDE, LEAST_ASIDE, MOST_ASIDE);
  const search = async (within: number): Promise<RouteResult> => {
    const index = await trailsNear(line, within);
    const stops = line.map((point) => index.nearest(point, SNAP));
    return stops.every((stop) => stop !== undefined) ? findRoute(index, stops, { grade, exposure }) : { status: "unreachable" };
  };
  const result = await search(aside);
  return result.status === "found" ? result : search(aside * WIDER);
}, KEPT);
