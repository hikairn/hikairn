import { analyse, type Bounds, boundsOf, fromTile, join, type LonLat, type Mapped, readTags, SPACING, type Tags, type Track } from "@hikairn/engine";
import CheapRuler from "cheap-ruler";
import pLimit from "p-limit";
import { getJson, once } from "./fetch.ts";
import { distantRelief, relief, roughRelief } from "./relief.ts";
import { HIKE_TILES_KEPT, HIKE_TILES_ZOOM } from "./sources.ts";

const API = "https://hiking.waymarkedtrails.org/api/v1";
/** Width of the world for the service, which counts from its centre. */
const WORLD = 2 * 20037508.34;
/** International hikes cross whole countries and weigh several megabytes each. */
const TOO_LONG = "INT";
/** Hikes whose names are asked for at once. */
const TOGETHER = 200;
/** Ways further apart than this belong to different parts of a hike, in metres. */
const GAP = 60;
/** Walks of several days are outlined on a lighter relief, with points further apart. In metres. */
const LONG = 50_000;
const LONG_SPACING = 100;
/** Points rated at once, so that the fine relief of a long walk is never in memory as a whole. */
const STRETCH = 1000;
/** Requests at the same time, to stay light on a volunteer service. */
const queue = pLimit(6);

export interface Hike {
  id: number;
  name: string;
  /** Its parts in the tiles where it was found. */
  lines: { points: LonLat[]; bounds: Bounds }[];
}

type Outline = { type: "LineString"; coordinates: [x: number, y: number][] } | { type: "MultiLineString"; coordinates: [x: number, y: number][][] };
interface Way {
  route_type: "base";
  tags: Tags;
  geometry: { coordinates: [x: number, y: number][] };
}
interface Part {
  route_type: string;
  ways?: RoutePart[];
  main?: RoutePart[];
  forward?: RoutePart[];
}
type RoutePart = Way | Part;

const isWay = (part: RoutePart): part is Way => part.route_type === "base";

const toLonLat = ([x, y]: [number, number]) => fromTile([x / WORLD + 0.5, 0.5 - y / WORLD], 0);

/** What a tile holds: ways with the hikes that follow them, and signposts. */
interface Tile {
  features: { geometry: Outline; properties: { type: string; top_relations?: number[] } }[];
}
interface Name {
  id: number;
  name?: string;
  ref?: string;
  group: string;
}
const names = new Map<number, Name>();

/** Learns the names of some hikes. */
async function learn(ids: number[]) {
  const unknown = ids.filter((id) => !names.has(id));
  const groups = Array.from({ length: Math.ceil(unknown.length / TOGETHER) }, (_, i) => unknown.slice(i * TOGETHER, (i + 1) * TOGETHER));
  await Promise.all(groups.map(async (group) => {
    const { results } = await queue(() => getJson<{ results: Name[] }>(`${API}/list/by_ids?relations=${group}`));
    for (const name of results) names.set(name.id, name);
  }));
}

/** Marked hikes of a tile, with their outlines there. */
export const listHikes = once(async (x: number, y: number): Promise<Hike[]> => {
  const { features = [] } = await queue(() => getJson<Partial<Tile>>(`${API}/tiles/${HIKE_TILES_ZOOM}/${x}/${y}.json`));
  const hikes = new Map<number, Hike["lines"]>();
  for (const { geometry, properties: { type, top_relations: ids = [] } } of features) {
    if (type !== "way") continue;
    const parts = geometry.type === "LineString" ? [geometry.coordinates] : geometry.coordinates;
    const lines = parts.map((part) => part.map(toLonLat)).map((points) => ({ points, bounds: boundsOf(points) }));
    for (const id of ids) hikes.set(id, [...(hikes.get(id) ?? []), ...lines]);
  }
  await learn([...hikes.keys()]);
  return [...hikes].flatMap(([id, lines]) => {
    const { name, ref, group } = names.get(id) ?? {};
    const shown = name ?? ref ?? "";
    // Those with only a number are links between signposts.
    return group !== TOO_LONG && /\p{L}/u.test(shown) ? [{ id, name: shown, lines }] : [];
  });
}, HIKE_TILES_KEPT);

/** Lines up the ways of a hike and keeps its longest unbroken part. */
function follow(ways: Way[]) {
  const parts: { line: LonLat[]; mapped: Mapped[]; ways: number }[] = [];
  for (const { tags, geometry } of ways) {
    let line = geometry.coordinates.map(toLonLat);
    if (line.length < 2) continue;
    const ruler = new CheapRuler(line[0][1], "meters");
    const mapped = Array.from({ length: line.length - 1 }, () => readTags(tags));
    const part = parts.at(-1);
    const near = (point: LonLat) => Math.min(ruler.distance(point, line[0]), ruler.distance(point, line.at(-1)!));
    if (!part || Math.min(near(part.line.at(-1)!), part.ways === 1 ? near(part.line[0]) : Infinity) > GAP) {
      parts.push({ line, mapped, ways: 1 });
      continue;
    }
    // The second way tells which end of the first one the hike leaves from.
    if (part.ways === 1 && near(part.line[0]) < near(part.line.at(-1)!)) part.line.reverse();
    const end = part.line.at(-1)!;
    if (ruler.distance(end, line.at(-1)!) < ruler.distance(end, line[0])) line = line.reverse();
    part.ways++;
    part.line.push(...line);
    part.mapped.push(mapped[0], ...mapped);
  }
  return parts.reduce((longest, part) => (part.line.length > longest.line.length ? part : longest), { line: [], mapped: [], ways: 0 });
}

const flatten = (part: RoutePart): Way[] =>
  (isWay(part) ? [part] : (part.ways ?? part.main ?? part.forward ?? []).flatMap(flatten));

const loadLine = once((id: number) => queue(async () => {
  const { route } = await getJson<{ route: Part & { length: number } }>(`${API}/details/relation/${id}`);
  return { ...follow(flatten(route)), long: route.length > LONG };
}));

/** Rates a hike, either in full or as a quick outline for a list. */
export async function loadHike(id: number, outline: boolean): Promise<Track> {
  const { line, mapped, long } = await loadLine(id);
  if (line.length < 2) throw new Error(`Hike ${id} has no line`);
  if (outline) return analyse(line, long ? distantRelief : roughRelief, (segment) => mapped[segment], long ? LONG_SPACING : SPACING);
  const stretches: Track[] = [];
  for (let from = 0; from < line.length - 1; from += STRETCH) {
    stretches.push(await analyse(line.slice(from, from + STRETCH + 1), relief, (segment) => mapped[from + segment]));
  }
  return join(stretches);
}
