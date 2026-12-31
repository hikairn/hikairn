import {
  clamp,
  exposureAt,
  findRoute,
  fromTile,
  levelIn,
  type LonLat,
  pixelMeters,
  type RouteResult,
  rulerAt,
  segmentAt,
  toTile,
  TrailIndex,
  worldMeters,
  YES,
} from "@hikairn/engine";
import PQueue from "p-queue";
import { once } from "./memory.ts";
import { describeTile, rateTile, weightOfTrails } from "./trails.ts";
import { TRAIL_TILES_ZOOM, WIDEST_ZOOM } from "../zooms.ts";

/** Furthest a stop can be from a trail, in meters. */
const SNAP = 300;
/**
 * How far on both sides of a straight line trails are searched: a share of its length, within
 * bounds in meters.
 */
const ASIDE = 0.25;
const [LEAST_ASIDE, MOST_ASIDE] = [1000, 5000];
/** What the search is widened by when nothing suits closer. */
const WIDER = 2.5;

/** Tiles read at the same time. A long route crosses more than a hundred. */
const turns = new PQueue({ concurrency: 6 });
const indexWith = (read: typeof rateTile) =>
  once(
    async (...tiles: [x: number, y: number][]) =>
      new TrailIndex(
        (await Promise.all(tiles.map(([x, y]) => turns.add(() => read(x, y))))).flat(),
      ),
    // It also holds where each point is.
    ({ trails }) => 2 * weightOfTrails(trails),
  );
const [rated, described] = [indexWith(rateTile), indexWith(describeTile)];
/**
 * Trails within some meters of a line, with their ratings, then with what the map alone says of
 * them.
 */
const ratedNear = (line: LonLat[], within: number) => rated(...tilesAlong(line, within));
export const trailsNear = (line: LonLat[], within: number) =>
  described(...tilesAlong(line, within));

/** Tiles within some meters of a line that is not longer than a few of them. */
function tilesAlong(line: LonLat[], within: number) {
  const ruler = rulerAt(line[0]);
  const places = line.map((point) => toTile(point, TRAIL_TILES_ZOOM));
  const size = worldMeters(line[0][1]) / 2 ** TRAIL_TILES_ZOOM;
  const [columns, rows] = [0, 1].map((axis) => {
    const values = places.map((place) => place[axis]);
    return [
      Math.floor(Math.min(...values) - within / size),
      Math.floor(Math.max(...values) + within / size),
    ];
  });
  const tiles: [x: number, y: number][] = [];
  for (let x = columns[0]; x <= columns[1]; x++)
    for (let y = rows[0]; y <= rows[1]; y++) {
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

/**
 * What is known of the trail that the map draws at a point, if any. It can be off by a pixel of the
 * widest tiles.
 */
export async function describeTrail(point: LonLat) {
  const within = pixelMeters(point[1], WIDEST_ZOOM);
  const stop = (await ratedNear([point], within)).nearest(point, within);
  if (!stop) return null;
  const { trail } = stop;
  const segment = segmentAt(trail, stop.index);
  return {
    name: trail.name,
    grade: levelIn(trail.grade, segment),
    exposure: exposureAt(trail, segment),
    atLeast: trail.coarse[segment] === YES,
  };
}

/**
 * Shortest way between two stops within the limits. The search goes further aside when nothing
 * suits.
 */
export const findLeg = once(
  async (
    fromLon: number,
    fromLat: number,
    toLon: number,
    toLat: number,
    grade: number,
    exposure: number,
  ): Promise<RouteResult> => {
    const line: LonLat[] = [
      [fromLon, fromLat],
      [toLon, toLat],
    ];
    const aside = clamp(
      rulerAt(line[0]).distance(line[0], line[1]) * ASIDE,
      LEAST_ASIDE,
      MOST_ASIDE,
    );
    const search = async (within: number): Promise<RouteResult> => {
      const index = await ratedNear(line, within);
      const [from, to] = line.map((point) => index.nearest(point, SNAP));
      return from && to
        ? findRoute(index, from, to, { grade, exposure })
        : { status: "unreachable" };
    };
    const result = await search(aside);
    return result.status === "found" ? result : search(aside * WIDER);
  },
);
