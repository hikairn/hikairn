import { analyse, type Bounds, distancesOf, fromTile, type LonLat, readTags, SPACING, type Tags, toTile, type Trail } from "@rando/engine";
import CheapRuler from "cheap-ruler";
import { clipPolyline } from "lineclip";
import { levelAt } from "../colours.ts";
import { once } from "./fetch.ts";
import { layOut, type Line } from "./lines.ts";
import { reliefAt } from "./relief.ts";
import { TRAIL_TILES, TRAIL_TILES_ZOOM } from "./sources.ts";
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

const rateTile = async (x: number, y: number) => (await Promise.all([rateTrails(TRAIL_TILES_ZOOM, x, y), rateRest(x, y)])).flat();

async function ratedLines(zoom: number, x: number, y: number) {
  return (await rateTrails(zoom, x, y)).map((trail): Line => {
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
}

async function mappedLines(zoom: number, x: number, y: number) {
  return (await readTrails(zoom, x, y)).filter(isTrail).map(({ line, tags }): Line => {
    const { kind, grade = kind === "track" ? 1 : 0 } = readTags(tags);
    const levels = { grade: grade - 1, exposure: -1, slope: -1 };
    return { points: line, levels: () => levels };
  });
}

/** Trails of a tile as they are mapped, or rated, which takes longer. */
export const trailLines = async (zoom: number, x: number, y: number, rated: boolean) => layOut(await (rated ? ratedLines : mappedLines)(zoom, x, y), zoom, x, y);

export async function rateArea([west, south, east, north]: Bounds): Promise<Trail[]> {
  const [left, top] = toTile([west, north], TRAIL_TILES_ZOOM).map(Math.floor);
  const [right, bottom] = toTile([east, south], TRAIL_TILES_ZOOM).map(Math.floor);
  const tiles: Promise<Trail[]>[] = [];
  for (let x = left; x <= right; x++) for (let y = top; y <= bottom; y++) tiles.push(rateTile(x, y));
  return (await Promise.all(tiles)).flat();
}

export async function rateAlong(line: LonLat[]): Promise<Trail[]> {
  const tiles = new Map(line.map((point) => {
    const [x, y] = toTile(point, TRAIL_TILES_ZOOM).map(Math.floor);
    return [`${x}/${y}`, [x, y]];
  }));
  return (await Promise.all([...tiles.values()].map(([x, y]) => rateTile(x, y)))).flat();
}
