import { analyse, type Bounds, fromTile, linkTrails, type LonLat, readTags, type Tags, toTile, type Trail } from "@rando/engine";
import CheapRuler from "cheap-ruler";
import { clipPolyline } from "lineclip";
import { once } from "./fetch.ts";
import { reliefAt } from "./relief.ts";
import { LAST_ZOOM, TRAIL_TILES } from "./sources.ts";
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

/** Ways of a tile one can walk on, before any rating. Only the finest tiles of the base map have the tracks and roads that lead to trails. */
const readWays = once(async (zoom: number, x: number, y: number): Promise<Way[]> => {
  const trails = (await readTile(TRAIL_TILES, "trail", zoom, x, y)).filter(walkable);
  if (zoom < LAST_ZOOM) return trails;
  const roads = await readTile(await mapTiles(), "transportation", zoom, x, y);
  const ofClass = (classes: string[]) => roads.filter(({ tags }) => classes.includes(tags.class ?? ""))
    .map((way): Way => ({ ...way, tags: { highway: way.tags.class, access: way.tags.access } })).filter(walkable);
  // The trail tiles leave out many tracks.
  const ruler = new CheapRuler(fromTile([x, y], zoom)[1], "meters");
  const tracks = ofClass(["track"]).filter(({ line }) => {
    const middle = line[line.length >> 1];
    return !trails.some((trail) => ruler.distance(ruler.pointOnLine(trail.line, middle).point, middle) < SAME_WAY);
  });
  return [...trails, ...tracks, ...ofClass(ROADS)];
}, KEPT);

/** Stretches of road in a tile that lead from a trail to another. */
export async function readLinks(zoom: number, x: number, y: number): Promise<LonLat[][]> {
  if (zoom < LAST_ZOOM || (await readWays(zoom, x, y)).every(isTrail)) return [];
  const around = await Promise.all(Array.from({ length: 9 }, (_, i) => readWays(zoom, x - 1 + (i % 3), y - 1 + Math.floor(i / 3))));
  const [trails, roads] = [isTrail, (way: Way) => !isTrail(way)].map((test) => around.flat().filter(test).map(({ line }) => line));
  const [west, north] = fromTile([x, y], zoom);
  const [east, south] = fromTile([x + 1, y + 1], zoom);
  return linkTrails(trails, roads).flatMap((link) => clipPolyline(link, [west, south, east, north])) as LonLat[][];
}

/** Rates the trails of a tile, and the roads that connect them, from the relief of the same zoom. */
export const rateTile = once(async (zoom: number, x: number, y: number): Promise<Trail[]> => {
  const ways = await readWays(zoom, x, y);
  return Promise.all(ways.map(async ({ id, tags, line }) => {
    const mapped = readTags(tags);
    const track = await analyse(line, reliefAt(zoom), () => mapped);
    return { id, name: tags.name, kind: mapped.kind, ...track };
  }));
}, KEPT);

/** Trails of a tile with the grade that they have on the map, or none. Nothing is worked out. */
export const mappedTrails = async (zoom: number, x: number, y: number) =>
  (await readTile(TRAIL_TILES, "trail", zoom, x, y)).filter(walkable).map(({ tags, line }) => ({ line, ...readTags(tags) })).filter(({ kind }) => kind !== "road");

export async function rateArea([west, south, east, north]: Bounds): Promise<Trail[]> {
  const [left, top] = toTile([west, north], LAST_ZOOM).map(Math.floor);
  const [right, bottom] = toTile([east, south], LAST_ZOOM).map(Math.floor);
  const tiles: Promise<Trail[]>[] = [];
  for (let x = left; x <= right; x++) for (let y = top; y <= bottom; y++) tiles.push(rateTile(LAST_ZOOM, x, y));
  return (await Promise.all(tiles)).flat();
}

export async function rateAlong(line: LonLat[]): Promise<Trail[]> {
  const tiles = new Map(line.map((point) => {
    const [x, y] = toTile(point, LAST_ZOOM).map(Math.floor);
    return [`${x}/${y}`, [x, y]];
  }));
  return (await Promise.all([...tiles.values()].map(([x, y]) => rateTile(LAST_ZOOM, x, y)))).flat();
}
