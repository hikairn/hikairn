import { VectorTile } from "@mapbox/vector-tile";
import { analyse, type Bounds, distancesOf, linkTrails, type LonLat, readTags, type Tags, toTile, type Trail } from "@rando/engine";
import CheapRuler from "cheap-ruler";
import { clipPolyline } from "lineclip";
import { PbfReader } from "pbf";
import { levelAt } from "../colours.ts";
import { getJson, once } from "./fetch.ts";
import { layOut, type Line } from "./lines.ts";
import { relief } from "./relief.ts";
import { MAP_TILES, TRAIL_TILES } from "./sources.ts";

/** The finest zoom of both sets of tiles. */
const ZOOM = 14;
/** Roads one can walk on to get from a trail to another. */
const ROADS = ["minor", "service", "tertiary", "secondary", "primary"];

/** Lines this close are the same way in both sets of tiles, in metres. */
const SAME_WAY = 10;

interface Way {
  id: string;
  tags: Tags;
  line: LonLat[];
  /** Whether only the base map has it. */
  minor?: boolean;
}

const roadTiles = once(async () => (await getJson<{ tiles: string[] }>(MAP_TILES)).tiles[0]);

function toLonLat(x: number, y: number, zoom: number): LonLat {
  const angle = Math.PI * (1 - (2 * y) / 2 ** zoom);
  return [(x / 2 ** zoom) * 360 - 180, (Math.atan(Math.sinh(angle)) * 180) / Math.PI];
}

async function readTile(template: string, layerName: string, x: number, y: number, zoom = ZOOM): Promise<Way[]> {
  const url = template.replace("{z}", String(zoom)).replace("{x}", String(x)).replace("{y}", String(y));
  const response = await fetch(url);
  if (response.status === 404) return [];
  if (!response.ok) throw new Error(`${response.status} from ${url}`);
  const layer = new VectorTile(new PbfReader(new Uint8Array(await response.arrayBuffer()))).layers[layerName];
  if (!layer) return [];

  const { extent } = layer;
  return Array.from({ length: layer.length }, (_, i) => layer.feature(i)).filter(({ type }) => type === 2).flatMap((feature, i) =>
    feature.loadGeometry()
      // Tiles overlap a little. Cutting them at their edge keeps each stretch once.
      .flatMap((ring) => clipPolyline(ring.map((point) => [point.x, point.y]), [0, 0, extent, extent]))
      .filter((line) => line.length > 1)
      .map((line, part) => ({
        id: `${layerName}/${x}/${y}/${i}/${part}`, tags: feature.properties as Tags, line: line.map(([px, py]) => toLonLat(x + px / extent, y + py / extent, zoom)),
      })));
}

const walkable = ({ tags }: Way) => !!tags.highway && !["no", "private"].includes(tags.foot ?? tags.access ?? "");

const isTrail = ({ tags }: Way) => readTags(tags).kind !== "road";

/** Ways of a tile one can walk on, before any rating. */
const readWays = once(async (x: number, y: number): Promise<Way[]> => {
  const [trails, roads] = await Promise.all([
    readTile(TRAIL_TILES, "trail", x, y),
    roadTiles().then((template) => readTile(template, "transportation", x, y)),
  ]);
  const ofClass = (classes: string[]) => roads.filter(({ tags }) => classes.includes(tags.class ?? ""))
    .map((way): Way => ({ ...way, minor: true, tags: { highway: way.tags.class, access: way.tags.access } })).filter(walkable);
  // The trail tiles leave out many tracks.
  const ruler = new CheapRuler(toLonLat(x, y, ZOOM)[1], "meters");
  const tracks = ofClass(["track"]).filter(({ line }) => {
    const middle = line[line.length >> 1];
    return !trails.some((trail) => ruler.distance(ruler.pointOnLine(trail.line, middle).point, middle) < SAME_WAY);
  });
  return [...trails.filter(walkable), ...tracks, ...ofClass(ROADS)];
});

/** Stretches of road in a tile that lead from a trail to another. */
async function readLinks(x: number, y: number): Promise<LonLat[][]> {
  if ((await readWays(x, y)).every(isTrail)) return [];
  const around = await Promise.all(Array.from({ length: 9 }, (_, i) => readWays(x - 1 + (i % 3), y - 1 + Math.floor(i / 3))));
  const [trails, roads] = [isTrail, (way: Way) => !isTrail(way)].map((test) => around.flat().filter(test).map(({ line }) => line));
  const [west, north] = toLonLat(x, y, ZOOM);
  const [east, south] = toLonLat(x + 1, y + 1, ZOOM);
  return linkTrails(trails, roads).flatMap((link) => clipPolyline(link, [west, south, east, north])) as LonLat[][];
}

/** Rates the trails of a tile, and the roads that connect them. */
const rateTile = once(async (x: number, y: number): Promise<(Trail & Pick<Way, "minor">)[]> => {
  const ways = await readWays(x, y);
  return Promise.all(ways.map(async ({ id, tags, line, minor }) => {
    const mapped = readTags(tags);
    const { track } = await analyse(line, relief, () => mapped);
    return { id, name: tags.name, kind: mapped.kind, minor, ...track };
  }));
});

const UNRATED = { exposure: -1, slope: -1 };
const ROAD = { grade: -1, ...UNRATED, road: true, minor: true };

/** Trails of a tile as they are mapped, or rated, which takes longer. */
export async function trailLines(zoom: number, x: number, y: number, rated: boolean) {
  if (!rated) {
    const ways = (await readTile(TRAIL_TILES, "trail", x, y, zoom)).filter(walkable).map(({ tags, line }) => ({ line, ...readTags(tags) }));
    const lines = ways.filter(({ kind }) => kind !== "road").map(({ line, kind, grade = kind === "track" ? 1 : 0 }): Line => {
      const levels = { grade: grade - 1, ...UNRATED };
      return { points: line, levels: () => levels };
    });
    return layOut(lines, zoom, x, y);
  }
  const span = 2 ** (ZOOM - zoom);
  const parts = Array.from({ length: span * span }, (_, i) => rateTile(x * span + (i % span), y * span + Math.floor(i / span)));
  const links = Array.from({ length: span * span }, (_, i) => readLinks(x * span + (i % span), y * span + Math.floor(i / span)));
  const roads = (await Promise.all(links)).flat().map((points): Line => ({ points, levels: () => ROAD }));
  const trails = (await Promise.all(parts)).flat().filter(({ kind }) => kind !== "road");
  return layOut([...roads, ...trails.map((trail): Line => {
    const distances = distancesOf(trail);
    const level = (i: number, mode: "grade" | "exposure" | "slope") => levelAt(trail, i, mode, distances);
    return {
      points: trail.points, distances,
      levels: (i) => ({ grade: level(i, "grade"), exposure: level(i, "exposure"), slope: level(i, "slope"), estimated: trail.source[i] === "e", coarse: trail.coarse[i] === "1", minor: trail.minor }),
    };
  })], zoom, x, y);
}

export async function rateArea([west, south, east, north]: Bounds): Promise<Trail[]> {
  const [left, top] = toTile([west, north], ZOOM).map(Math.floor);
  const [right, bottom] = toTile([east, south], ZOOM).map(Math.floor);
  const tiles: Promise<Trail[]>[] = [];
  for (let x = left; x <= right; x++) for (let y = top; y <= bottom; y++) tiles.push(rateTile(x, y));
  return (await Promise.all(tiles)).flat();
}

export async function rateAlong(line: LonLat[]): Promise<Trail[]> {
  const tiles = new Map(line.map((point) => {
    const [x, y] = toTile(point, ZOOM).map(Math.floor);
    return [`${x}/${y}`, [x, y]];
  }));
  return (await Promise.all([...tiles.values()].map(([x, y]) => rateTile(x, y)))).flat();
}
