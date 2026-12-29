import { analyse, boundsOf, distancesOf, fromTile, type LonLat, readTags, SPACING, type Tags, toTile, type Trail } from "@hikairn/engine";
import CheapRuler from "cheap-ruler";
import Flatbush from "flatbush";
import { clipPolyline } from "lineclip";
import { levelAt, runs } from "../colours.ts";
import { once } from "./fetch.ts";
import type { Hike } from "./hikes.ts";
import { layOut, type Line, waysOf } from "./lines.ts";
import { reliefAt } from "./relief.ts";
import { HIKE_TILES_ZOOM, TRAIL_TILES, TRAIL_TILES_ZOOM } from "./sources.ts";
import { mapTiles, readLayers } from "./vectorTiles.ts";

/** Roads one can walk on to get from a trail to another. */
const ROADS = ["minor", "service", "tertiary", "secondary", "primary"];

/** Tiles whose trails are remembered. */
const KEPT = 256;

/** Lines this close are the same way in both sets of tiles, in metres. */
const SAME_WAY = 10;

interface Way {
  id: string;
  tags: Tags;
  line: LonLat[];
}

async function readTile(tiles: string, layerName: string, zoom: number, x: number, y: number): Promise<Way[]> {
  const layer = (await readLayers(tiles, zoom, x, y))[layerName];
  if (!layer) return [];

  const { extent } = layer;
  return Array.from({ length: layer.length }, (_, i) => layer.feature(i)).filter(({ type }) => type === 2).flatMap((feature, i) =>
    feature.loadGeometry()
      // Tiles overlap a little. Cutting them at their edge keeps each stretch once.
      .flatMap((ring) => clipPolyline(ring.map((point) => [point.x, point.y]), [0, 0, extent, extent]))
      .filter((line) => line.length > 1)
      .map((line, part) => ({
        id: `${layerName}/${x}/${y}/${i}/${part}`, tags: feature.properties as Tags, line: line.map(([px, py]) => fromTile([x + px / extent, y + py / extent], zoom)),
      })));
}

const walkable = ({ tags }: Way) => !!tags.highway && !["no", "private"].includes(tags.foot ?? tags.access ?? "");

const isTrail = ({ tags }: Way) => readTags(tags).kind !== "road";

const readTrails = once(async (zoom: number, x: number, y: number) => (await readTile(TRAIL_TILES, "trail", zoom, x, y)).filter(walkable), KEPT);

/** Tracks that the trail tiles leave out, and roads. Only the finest tiles of the base map have them. */
const readRest = once(async (x: number, y: number): Promise<Way[]> => {
  const [trails, ways] = await Promise.all([
    readTrails(TRAIL_TILES_ZOOM, x, y),
    mapTiles().then((tiles) => readTile(tiles, "transportation", TRAIL_TILES_ZOOM, x, y)),
  ]);
  const ofClass = (classes: string[]) => ways.filter(({ tags }) => classes.includes(tags.class ?? ""))
    .map((way): Way => ({ ...way, tags: { highway: way.tags.class, access: way.tags.access } })).filter(walkable);
  const ruler = new CheapRuler(fromTile([x, y], TRAIL_TILES_ZOOM)[1], "meters");
  const tracks = ofClass(["track"]).filter(({ line }) => {
    const middle = line[line.length >> 1];
    return !trails.some((trail) => ruler.distance(ruler.pointOnLine(trail.line, middle).point, middle) < SAME_WAY);
  });
  return [...tracks, ...ofClass(ROADS)];
}, KEPT);

type ListHikes = (x: number, y: number) => Promise<Hike[]>;

/** Parts of the marked hikes of a tile that no trail covers. They follow tracks and roads, which the trail tiles leave out. */
async function readHikes(zoom: number, x: number, y: number, listHikes: ListHikes): Promise<Way[]> {
  const [down, up] = [Math.max(HIKE_TILES_ZOOM - zoom, 0), Math.max(zoom - HIKE_TILES_ZOOM, 0)];
  const side = Array.from({ length: 2 ** down }, (_, i) => i);
  const tiles = side.flatMap((column) => side.map((row) => listHikes(((x << down) >> up) + column, ((y << down) >> up) + row)));
  const [trails, hikes] = await Promise.all([readTrails(zoom, x, y), Promise.all(tiles)]);
  const ruler = new CheapRuler(fromTile([x, y], zoom)[1], "meters");
  const same = SAME_WAY * 2 ** (TRAIL_TILES_ZOOM - zoom);
  const shown = trails.filter(isTrail);
  // It cannot be empty.
  const index = shown.length ? new Flatbush(shown.length) : null;
  for (const { line } of shown) index!.add(...ruler.bufferBBox(boundsOf(line), same));
  index?.finish();
  const covered = ([lonA, latA]: LonLat, [lonB, latB]: LonLat) => {
    const middle: LonLat = [(lonA + lonB) / 2, (latA + latB) / 2];
    return !!index?.search(...middle, ...middle).some((i) => ruler.distance(ruler.pointOnLine(shown[i].line, middle).point, middle) < same);
  };
  return waysOf(hikes.flat())
    .flatMap((way) => clipPolyline(way.map((point) => { const [px, py] = toTile(point, zoom); return [px - x, py - y]; }), [0, 0, 1, 1]))
    .map((way) => way.map(([px, py]) => fromTile([x + px, y + py], zoom)))
    .flatMap((way) => runs(way.length - 1, (i) => covered(way[i], way[i + 1])).filter(({ key }) => !key).map(({ from, to }) => way.slice(from, to + 1)))
    .map((line, i) => ({ id: `hike/${zoom}/${x}/${y}/${i}`, tags: { highway: "track" }, line }));
}

/** Rates ways from the relief of a zoom, at points as far apart as it is coarse. */
const rate = (ways: Way[], zoom: number): Promise<Trail[]> => Promise.all(ways.map(async ({ id, tags, line }) => {
  const mapped = readTags(tags);
  const track = await analyse(line, reliefAt(zoom), () => mapped, SPACING * 2 ** (TRAIL_TILES_ZOOM - zoom));
  return { id, name: tags.name, kind: mapped.kind, ...track };
}));

const rateTrails = once(async (zoom: number, x: number, y: number) => rate((await readTrails(zoom, x, y)).filter(isTrail), zoom), KEPT);
/** The map leaves these to its background, but routes follow them too. */
const rateRest = once(async (x: number, y: number) => {
  const roads = (await readTrails(TRAIL_TILES_ZOOM, x, y)).filter((way) => !isTrail(way));
  return rate([...roads, ...await readRest(x, y)], TRAIL_TILES_ZOOM);
}, KEPT);

export const rateTile = async (x: number, y: number) => (await Promise.all([rateTrails(TRAIL_TILES_ZOOM, x, y), rateRest(x, y)])).flat();

const ratedLines = (trails: Trail[]) =>
  trails.map((trail): Line => {
    const distances = distancesOf(trail);
    return {
      points: trail.points,
      levels: (i) => ({
        grade: levelAt(trail, i, "grade", distances), slope: levelAt(trail, i, "slope", distances),
        // A coarse relief shows the drops that it knows. It gets finer when the map comes closer.
        exposure: Math.max(levelAt(trail, i, "exposure", distances), 0),
      }),
    };
  });

const mappedLines = (ways: Way[]) =>
  ways.map(({ line, tags }): Line => {
    const { kind, grade = kind === "track" ? 1 : 0 } = readTags(tags);
    const levels = { grade: grade - 1, exposure: -1, slope: -1 };
    return { points: line, levels: () => levels };
  });

const sets = {
  mapped: async (zoom: number, x: number, y: number) => mappedLines((await readTrails(zoom, x, y)).filter(isTrail)),
  /** The same with their ratings, which take longer. */
  rated: async (zoom: number, x: number, y: number) => ratedLines(await rateTrails(zoom, x, y)),
  /** What marked hikes add to them. */
  hikes: async (zoom: number, x: number, y: number, listHikes: ListHikes) => ratedLines(await rate(await readHikes(zoom, x, y, listHikes), zoom)),
};
export type TrailSet = keyof typeof sets;

/** Trails of a tile, ready to be drawn. */
export const trailLines = async (set: TrailSet, zoom: number, x: number, y: number, listHikes: ListHikes) => layOut(await sets[set](zoom, x, y, listHikes), zoom, x, y);

export async function rateAlong(line: LonLat[]): Promise<Trail[]> {
  const tiles = new Map(line.map((point) => {
    const [x, y] = toTile(point, TRAIL_TILES_ZOOM).map(Math.floor);
    return [`${x}/${y}`, [x, y]];
  }));
  return (await Promise.all([...tiles.values()].map(([x, y]) => rateTile(x, y)))).flat();
}
