import {
  boundsOf,
  densify,
  distanceToLine,
  EXPOSURE_MARGIN,
  fromTile,
  heldBy,
  judge,
  type LonLat,
  middleOf,
  partOf,
  pixelMeters,
  readTags,
  type Relief,
  rulerAt,
  runs,
  SPACING,
  type Tags,
  toTile,
  type Trail,
} from "@hikairn/engine";
import type { ReliefUnder } from "@hikairn/engine/scene/source";
import Flatbush from "flatbush";
import { clipPolyline } from "lineclip";
import { once } from "./memory.ts";
import type { Hike } from "./hikes.ts";
import { FORBIDDEN, layOut, type Line, linesOf, ratedLine, UNRATED } from "./lines.ts";
import { relief, reliefUnder } from "./relief.ts";
import { TRAIL_TILES } from "./sources.ts";
import { featuresOf, LINE, mapTiles, readLayers } from "./vectorTiles.ts";
import { MAP_TILES_ZOOM, hikeTilesOf, TRAIL_SOURCE_ZOOM, TRAIL_TILES_ZOOM } from "../zooms.ts";

/** Roads one can walk on to get from a trail to another. */
const ROADS = ["minor", "service", "tertiary", "secondary", "primary"];

/** Lines this close are the same way in both sets of tiles, in meters. */
const SAME_WAY = 10;

interface Way {
  id: string;
  tags: Tags;
  line: LonLat[];
}

/** The ways of a tile, cut out of the one that holds it at the finest zoom of its server. */
async function readTile(
  tiles: string,
  layerName: string,
  zoom: number,
  x: number,
  y: number,
  finest = zoom,
): Promise<Way[]> {
  const source = heldBy({ zoom, x, y }, finest);
  const layer = (await readLayers(tiles, source.zoom, source.x, source.y))[layerName];
  if (!layer) return [];

  const { extent } = layer;
  const [left, top, size] = partOf({ zoom, x, y }, source).map((part) => part * extent);
  return featuresOf(layer, LINE).flatMap((feature, i) =>
    feature
      .loadGeometry()
      // Tiles overlap a little. Cutting them at their edge keeps each stretch once.
      .flatMap((ring) =>
        clipPolyline(
          ring.map((point) => [point.x, point.y]),
          [left, top, left + size, top + size],
        ),
      )
      .filter((line) => line.length > 1)
      .map((line, part) => ({
        id: `${layerName}/${x}/${y}/${i}/${part}`,
        tags: feature.properties as Tags,
        line: line.map(([px, py]) =>
          fromTile([source.x + px / extent, source.y + py / extent], source.zoom),
        ),
      })),
  );
}

const walkable = ({ tags }: Way) =>
  !!tags.highway && !["no", "private"].includes(tags.foot ?? tags.access ?? "");

const isTrail = ({ tags }: Way) => readTags(tags).kind !== "road";

/** Weight in bytes of a line or of a point, about, with what goes with it. */
const [LINE_WEIGHT, POINT_WEIGHT] = [300, 80];
const weightOf = (lines: { length: number }[]) =>
  lines.reduce((sum, { length }) => sum + LINE_WEIGHT + POINT_WEIGHT * length, 1);
const weightOfWays = (ways: Way[]) => weightOf(ways.map(({ line }) => line));
export const weightOfTrails = (trails: Trail[]) => weightOf(trails.map(({ points }) => points));

const readAll = once(
  (zoom: number, x: number, y: number) =>
    readTile(TRAIL_TILES, "trail", zoom, x, y, TRAIL_SOURCE_ZOOM),
  weightOfWays,
);
const readTrails = async (zoom: number, x: number, y: number) =>
  (await readAll(zoom, x, y)).filter(walkable);
/** Dashes and the gaps between them, in pixels of a tile. */
const [DASH, GAP] = [6, 6];
function dashesOf(line: LonLat[], zoom: number): LonLat[][] {
  const ruler = rulerAt(line[0]);
  const pixel = pixelMeters(line[0][1], zoom);
  const [dash, step] = [DASH * pixel, (DASH + GAP) * pixel];
  return Array.from({ length: Math.ceil(ruler.lineDistance(line) / step) }, (_, i) =>
    ruler.lineSliceAlong(i * step, i * step + dash, line),
  );
}

/** Trails where the map says that nobody may walk, which routes never take. */
const closedLines = async (zoom: number, x: number, y: number) =>
  (await readAll(zoom, x, y))
    .filter((way) => !walkable(way) && isTrail(way))
    .flatMap(({ line }) => dashesOf(line, zoom))
    .map((points): Line => ({ points, levels: () => FORBIDDEN }));

/**
 * Tracks that the trail tiles leave out, and roads. Only the finest tiles of the base map have
 * them, which are as wide as those of trails.
 */
const readRest = once(async (x: number, y: number): Promise<Way[]> => {
  const [trails, ways] = await Promise.all([
    readTrails(TRAIL_TILES_ZOOM, x, y),
    mapTiles().then((tiles) => readTile(tiles, "transportation", MAP_TILES_ZOOM, x, y)),
  ]);
  const ofClass = (classes: string[]) =>
    ways
      .filter(({ tags }) => classes.includes(tags.class ?? ""))
      .map((way): Way => ({ ...way, tags: { highway: way.tags.class, access: way.tags.access } }))
      .filter(walkable);
  const ruler = rulerAt(fromTile([x, y], TRAIL_TILES_ZOOM));
  const tracks = ofClass(["track"]).filter(({ line }) => {
    const middle = line[line.length >> 1];
    return !trails.some((trail) => distanceToLine(ruler, trail.line, middle) < SAME_WAY);
  });
  return [...tracks, ...ofClass(ROADS)];
}, weightOfWays);

type ListHikes = (x: number, y: number) => Promise<Hike[]>;

/**
 * Parts of the marked hikes of a tile that no trail covers. They follow tracks and roads, which the
 * trail tiles leave out.
 */
async function readHikes(zoom: number, x: number, y: number, listHikes: ListHikes): Promise<Way[]> {
  const tiles = hikeTilesOf({ zoom, x, y }).map((place) => listHikes(place.x, place.y));
  const [trails, hikes] = await Promise.all([readTrails(zoom, x, y), Promise.all(tiles)]);
  const ruler = rulerAt(fromTile([x, y], zoom));
  const same = SAME_WAY * 2 ** (TRAIL_TILES_ZOOM - zoom);
  const shown = trails.filter(isTrail);
  // It cannot be empty.
  const index = shown.length ? new Flatbush(shown.length) : null;
  for (const { line } of shown) index!.add(...ruler.bufferBBox(boundsOf(line), same));
  index?.finish();
  const covered = (from: LonLat, to: LonLat) => {
    const middle = middleOf(from, to);
    return !!index
      ?.search(...middle, ...middle)
      .some((i) => distanceToLine(ruler, shown[i].line, middle) < same);
  };
  const [[west, north], [east, south]] = [fromTile([x, y], zoom), fromTile([x + 1, y + 1], zoom)];
  return linesOf(hikes.flat())
    .filter(
      ({ bounds }) =>
        bounds[0] <= east && bounds[1] <= north && bounds[2] >= west && bounds[3] >= south,
    )
    .flatMap(({ points }) =>
      clipPolyline(
        points.map((point) => {
          const [px, py] = toTile(point, zoom);
          return [px - x, py - y];
        }),
        [0, 0, 1, 1],
      ),
    )
    .map((way) => way.map(([px, py]) => fromTile([x + px, y + py], zoom)))
    .flatMap((way) =>
      runs(way.length - 1, (i) => covered(way[i], way[i + 1]))
        .filter(({ key }) => !key)
        .map(({ from, to }) => way.slice(from, to + 1)),
    )
    .map((line, i) => ({ id: `hike/${zoom}/${x}/${y}/${i}`, tags: { highway: "track" }, line }));
}

/** Longest that ratings hold their worker, in milliseconds. */
const TURN = 8;
let since = 0;
/**
 * Lets what came meanwhile have its turn. There are many trails to rate, and what shows the ground
 * must not wait for all of them.
 */
async function giveWay() {
  if (performance.now() - since < TURN) return;
  await new Promise((resolve) => setTimeout(resolve));
  since = performance.now();
}

/**
 * Rates ways from some relief, at points as far apart as their zoom is coarse. Without relief, only
 * the map is used.
 */
async function rate(ways: Way[], relief: Relief | null, zoom: number): Promise<Trail[]> {
  const lines = ways.map(({ line }) => densify(line, SPACING * 2 ** (TRAIL_TILES_ZOOM - zoom)));
  const heights =
    relief &&
    (await relief.near(
      lines.flatMap(({ points }) => points),
      EXPOSURE_MARGIN,
    ));
  const trails: Trail[] = [];
  for (const [i, { id, tags }] of ways.entries()) {
    await giveWay();
    const mapped = readTags(tags);
    trails.push({
      id,
      name: tags.name,
      kind: mapped.kind,
      ...judge(lines[i], heights, () => mapped),
    });
  }
  return trails;
}

/**
 * All the ways of a tile that one can walk on, with those that the map leaves to its background:
 * routes follow them too.
 */
const readWays = async (x: number, y: number) =>
  (await Promise.all([readTrails(TRAIL_TILES_ZOOM, x, y), readRest(x, y)])).flat();
export const rateTile = once(
  async (x: number, y: number) => rate(await readWays(x, y), relief, TRAIL_TILES_ZOOM),
  weightOfTrails,
);
/** The same with what the map says of them alone, which takes much less time. */
export const describeTile = once(
  async (x: number, y: number) => rate(await readWays(x, y), null, TRAIL_TILES_ZOOM),
  weightOfTrails,
);

/** A coarse relief shows the drops that it knows. It gets finer when the map comes closer. */
const ratedLines = (trails: Trail[]) =>
  trails
    .map((trail) => ratedLine(trail))
    .map(({ points, levels }): Line => ({
      points,
      levels: (i) => {
        const { exposure, ...others } = levels(i);
        return { ...others, exposure: Math.max(exposure, 0) };
      },
    }));

const mappedLines = (ways: Way[]) =>
  ways.map(({ line, tags }): Line => {
    const { kind, grade = kind === "track" ? 1 : 0 } = readTags(tags);
    const levels = { ...UNRATED, grade: grade - 1 };
    return { points: line, levels: () => levels };
  });

const sets = {
  mapped: async (zoom: number, x: number, y: number) => [
    ...(await closedLines(zoom, x, y)),
    ...mappedLines((await readTrails(zoom, x, y)).filter(isTrail)),
  ],
  /** The same with what the relief says of them, which takes longer. */
  rated: async (zoom: number, x: number, y: number, under?: ReliefUnder) => [
    ...(await closedLines(zoom, x, y)),
    ...ratedLines(
      await rate(
        (await readTrails(zoom, x, y)).filter(isTrail),
        reliefUnder({ zoom, x, y }, under!),
        zoom,
      ),
    ),
  ],
  /** What marked hikes add to them, with what the relief says when it is asked for. */
  hikes: async (
    zoom: number,
    x: number,
    y: number,
    under: ReliefUnder | undefined,
    listHikes: ListHikes,
  ) => {
    const ways = await readHikes(zoom, x, y, listHikes);
    return under
      ? ratedLines(await rate(ways, reliefUnder({ zoom, x, y }, under), zoom))
      : mappedLines(ways);
  },
};
export type TrailSet = keyof typeof sets;

/** Trails of a tile, ready to be drawn. Those that are rated read the relief that is under them. */
export const trailLines = async (
  set: TrailSet,
  zoom: number,
  x: number,
  y: number,
  under: ReliefUnder | undefined,
  listHikes: ListHikes,
) => layOut(await sets[set](zoom, x, y, under, listHikes), zoom, x, y);
