import { analyze, boundsOf, distanceToLine, EXPOSURE_MARGIN, fromTile, heldBy, type LonLat, middleOf, type Place, readTags, type Relief, rulerAt, SPACING, squareOf, type Tags, TILE_SIZE, toTile, type Trail, worldMeters } from "@hikairn/engine";
import type { ReliefUnder } from "@hikairn/engine/scene/source";
import Flatbush from "flatbush";
import { clipPolyline } from "lineclip";
import { runs } from "../colors.ts";
import { once } from "./fetch.ts";
import type { Hike } from "./hikes.ts";
import { FORBIDDEN, layOut, type Line, ratedLine, UNRATED, waysOf } from "./lines.ts";
import { relief, reliefShown } from "./relief.ts";
import { TRAIL_TILES } from "./sources.ts";
import { featuresOf, LINE, mapTiles, readLayers } from "./vectorTiles.ts";
import { HIKE_TILES_ZOOM, TRAIL_SOURCE_ZOOM, TRAIL_TILES_ZOOM } from "../zooms.ts";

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
async function readTile(tiles: string, layerName: string, zoom: number, x: number, y: number, finest = zoom): Promise<Way[]> {
  const source = heldBy({ zoom, x, y }, finest);
  const layer = (await readLayers(tiles, source.zoom, source.x, source.y))[layerName];
  if (!layer) return [];

  const { extent } = layer;
  const across = 2 ** (zoom - source.zoom);
  const size = extent / across;
  const [left, top] = [(x - source.x * across) * size, (y - source.y * across) * size];
  return featuresOf(layer, LINE).flatMap((feature, i) =>
    feature.loadGeometry()
      // Tiles overlap a little. Cutting them at their edge keeps each stretch once.
      .flatMap((ring) => clipPolyline(ring.map((point) => [point.x, point.y]), [left, top, left + size, top + size]))
      .filter((line) => line.length > 1)
      .map((line, part) => ({
        id: `${layerName}/${x}/${y}/${i}/${part}`, tags: feature.properties as Tags,
        line: line.map(([px, py]) => fromTile([source.x + px / extent, source.y + py / extent], source.zoom)),
      })));
}

const walkable = ({ tags }: Way) => !!tags.highway && !["no", "private"].includes(tags.foot ?? tags.access ?? "");

const isTrail = ({ tags }: Way) => readTags(tags).kind !== "road";

const readAll = once((zoom: number, x: number, y: number) => readTile(TRAIL_TILES, "trail", zoom, x, y, TRAIL_SOURCE_ZOOM));
const readTrails = async (zoom: number, x: number, y: number) => (await readAll(zoom, x, y)).filter(walkable);
/** Dashes and the gaps between them, in pixels of a tile. */
const [DASH, GAP] = [6, 6];
function dashesOf(line: LonLat[], zoom: number): LonLat[][] {
  const ruler = rulerAt(line[0]);
  const pixel = worldMeters(line[0][1]) / 2 ** zoom / TILE_SIZE;
  const [dash, step] = [DASH * pixel, (DASH + GAP) * pixel];
  return Array.from({ length: Math.ceil(ruler.lineDistance(line) / step) }, (_, i) => ruler.lineSliceAlong(i * step, i * step + dash, line));
}

/** Trails where the map says that nobody may walk. Routes never take them. */
const closedLines = async (zoom: number, x: number, y: number) =>
  (await readAll(zoom, x, y)).filter((way) => !walkable(way) && isTrail(way)).flatMap(({ line }) => dashesOf(line, zoom)).map((points): Line => ({ points, levels: () => FORBIDDEN }));

/** Tracks that the trail tiles leave out, and roads. Only the finest tiles of the base map have them. */
const readRest = once(async (x: number, y: number): Promise<Way[]> => {
  const [trails, ways] = await Promise.all([
    readTrails(TRAIL_TILES_ZOOM, x, y),
    mapTiles().then((tiles) => readTile(tiles, "transportation", TRAIL_TILES_ZOOM, x, y)),
  ]);
  const ofClass = (classes: string[]) => ways.filter(({ tags }) => classes.includes(tags.class ?? ""))
    .map((way): Way => ({ ...way, tags: { highway: way.tags.class, access: way.tags.access } })).filter(walkable);
  const ruler = rulerAt(fromTile([x, y], TRAIL_TILES_ZOOM));
  const tracks = ofClass(["track"]).filter(({ line }) => {
    const middle = line[line.length >> 1];
    return !trails.some((trail) => distanceToLine(ruler, trail.line, middle) < SAME_WAY);
  });
  return [...tracks, ...ofClass(ROADS)];
});

type ListHikes = (x: number, y: number) => Promise<Hike[]>;

/** Tiles of hikes that cover a tile. They all have the same zoom. */
function hikeTilesOf(tile: Place) {
  const { zoom, x, y } = heldBy(tile, HIKE_TILES_ZOOM);
  const across = 2 ** (HIKE_TILES_ZOOM - zoom);
  return squareOf(x * across, y * across, across);
}

/** Parts of the marked hikes of a tile that no trail covers. They follow tracks and roads, which the trail tiles leave out. */
async function readHikes(zoom: number, x: number, y: number, listHikes: ListHikes): Promise<Way[]> {
  const tiles = hikeTilesOf({ zoom, x, y }).map((place) => listHikes(...place));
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
    return !!index?.search(...middle, ...middle).some((i) => distanceToLine(ruler, shown[i].line, middle) < same);
  };
  return waysOf(hikes.flat())
    .flatMap((way) => clipPolyline(way.map((point) => { const [px, py] = toTile(point, zoom); return [px - x, py - y]; }), [0, 0, 1, 1]))
    .map((way) => way.map(([px, py]) => fromTile([x + px, y + py], zoom)))
    .flatMap((way) => runs(way.length - 1, (i) => covered(way[i], way[i + 1])).filter(({ key }) => !key).map(({ from, to }) => way.slice(from, to + 1)))
    .map((line, i) => ({ id: `hike/${zoom}/${x}/${y}/${i}`, tags: { highway: "track" }, line }));
}

/** Longest that ratings hold their worker, in milliseconds. */
const TURN = 8;
let since = 0;
/** Lets what came meanwhile have its turn. There are many trails to rate, and what shows the ground must not wait for all of them. */
async function giveWay() {
  if (performance.now() - since < TURN) return;
  await new Promise((resolve) => setTimeout(resolve));
  since = performance.now();
}

/** Rates ways from some relief, at points as far apart as their zoom is coarse. */
async function rate(ways: Way[], relief: Relief, zoom: number): Promise<Trail[]> {
  // All that the ways need is asked for together, then they are rated one after the other.
  await relief.near(ways.flatMap(({ line }) => line), EXPOSURE_MARGIN);
  const trails: Trail[] = [];
  for (const { id, tags, line } of ways) {
    await giveWay();
    const mapped = readTags(tags);
    const track = await analyze(line, relief, () => mapped, SPACING * 2 ** (TRAIL_TILES_ZOOM - zoom));
    trails.push({ id, name: tags.name, kind: mapped.kind, ...track });
  }
  return trails;
}

const rateTrails = once(async (x: number, y: number) => rate((await readTrails(TRAIL_TILES_ZOOM, x, y)).filter(isTrail), relief, TRAIL_TILES_ZOOM));
/** The map leaves these to its background, but routes follow them too. */
const rateRest = once(async (x: number, y: number) => {
  const roads = (await readTrails(TRAIL_TILES_ZOOM, x, y)).filter((way) => !isTrail(way));
  return rate([...roads, ...await readRest(x, y)], relief, TRAIL_TILES_ZOOM);
});

export const rateTile = async (x: number, y: number) => (await Promise.all([rateTrails(x, y), rateRest(x, y)])).flat();

/** A coarse relief shows the drops that it knows. It gets finer when the map comes closer. */
const ratedLines = (trails: Trail[]) =>
  trails.map(ratedLine).map(({ points, levels }): Line => ({ points, levels: (i) => {
    const { exposure, ...others } = levels(i);
    return { ...others, exposure: Math.max(exposure, 0) };
  } }));

const mappedLines = (ways: Way[]) =>
  ways.map(({ line, tags }): Line => {
    const { kind, grade = kind === "track" ? 1 : 0 } = readTags(tags);
    const levels = { ...UNRATED, grade: grade - 1 };
    return { points: line, levels: () => levels };
  });

const sets = {
  mapped: async (zoom: number, x: number, y: number) => mappedLines((await readTrails(zoom, x, y)).filter(isTrail)),
  /** The same with their ratings, which take longer. */
  rated: async (zoom: number, x: number, y: number, under: ReliefUnder) =>
    ratedLines(await rate((await readTrails(zoom, x, y)).filter(isTrail), reliefShown({ zoom, x, y }, under), zoom)),
  closed: closedLines,
  /** What marked hikes add to them. */
  hikes: async (zoom: number, x: number, y: number, under: ReliefUnder, listHikes: ListHikes) =>
    ratedLines(await rate(await readHikes(zoom, x, y, listHikes), reliefShown({ zoom, x, y }, under), zoom)),
};
export type TrailSet = keyof typeof sets;

/** Trails of a tile, ready to be drawn. Those that are rated read the relief that is under them. */
export const trailLines = async (set: TrailSet, zoom: number, x: number, y: number, under: ReliefUnder | undefined, listHikes: ListHikes) =>
  layOut(await sets[set](zoom, x, y, under!, listHikes), zoom, x, y);

export async function rateAlong(line: LonLat[]): Promise<Trail[]> {
  const tiles = new Map(line.map((point) => {
    const [x, y] = toTile(point, TRAIL_TILES_ZOOM).map(Math.floor);
    return [`${x}/${y}`, [x, y]];
  }));
  return (await Promise.all([...tiles.values()].map(([x, y]) => rateTile(x, y)))).flat();
}
