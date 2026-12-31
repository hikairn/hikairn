import {
  analyze,
  analyzeLong,
  type Bounds,
  boundsOf,
  fromTile,
  lengthOf,
  type LonLat,
  type Mapped,
  readTags,
  rulerAt,
  SPACING,
  type Tags,
  type Track,
} from "@hikairn/engine";
import { find, getJson } from "./fetch.ts";
import { once } from "./memory.ts";
import { distantRelief, relief, roughRelief } from "./relief.ts";
import { HIKES } from "./sources.ts";
import { HIKE_TILES_ZOOM } from "../zooms.ts";

/** Width of the world for the service, which counts from its center. */
const WORLD = 2 * 20037508.34;
/** International hikes cross whole countries and weigh several megabytes each. */
const TOO_LONG = "INT";
/** Hikes whose names are asked for at once. */
const TOGETHER = 200;
/** Ways further apart than this belong to different parts of a hike, in meters. */
const GAP = 60;
/** Walks of several days are outlined on a lighter relief, with points further apart. In meters. */
const LONG = 50_000;
const LONG_SPACING = 100;

export interface Hike {
  id: number;
  name: string;
  /** Its parts in the tiles where it was found. */
  lines: { points: LonLat[]; bounds: Bounds }[];
}

type Outline =
  | { type: "LineString"; coordinates: [x: number, y: number][] }
  | { type: "MultiLineString"; coordinates: [x: number, y: number][][] };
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
  const groups = Array.from({ length: Math.ceil(unknown.length / TOGETHER) }, (_, i) =>
    unknown.slice(i * TOGETHER, (i + 1) * TOGETHER),
  );
  await Promise.all(
    groups.map(async (group) => {
      const { results } = await getJson<{ results: Name[] }>(
        `${HIKES}/list/by_ids?relations=${group}`,
      );
      for (const name of results) names.set(name.id, name);
    }),
  );
}

/** Marked hikes of a tile, with their outlines there. */
export const listHikes = once(async (x: number, y: number): Promise<Hike[]> => {
  const { features = [] } = await getJson<Partial<Tile>>(
    `${HIKES}/tiles/${HIKE_TILES_ZOOM}/${x}/${y}.json`,
  );
  const hikes = new Map<number, Hike["lines"]>();
  for (const {
    geometry,
    properties: { type, top_relations: ids = [] },
  } of features) {
    if (type !== "way") continue;
    const parts = geometry.type === "LineString" ? [geometry.coordinates] : geometry.coordinates;
    const lines = parts
      .map((part) => part.map(toLonLat))
      .map((points) => ({ points, bounds: boundsOf(points) }));
    for (const id of ids) hikes.set(id, [...(hikes.get(id) ?? []), ...lines]);
  }
  await learn([...hikes.keys()]);
  return [...hikes].flatMap(([id, lines]) => {
    const { name, ref, group } = names.get(id) ?? {};
    const shown = name ?? ref ?? "";
    // Those with only a number are links between signposts.
    return group !== TOO_LONG && /\p{L}/u.test(shown) ? [{ id, name: shown, lines }] : [];
  });
});

/** Lines up the ways of a hike and keeps its longest unbroken part. */
function follow(ways: Way[]) {
  const parts: { line: LonLat[]; mapped: Mapped[]; ways: number }[] = [];
  for (const { tags, geometry } of ways) {
    let line = geometry.coordinates.map(toLonLat);
    if (line.length < 2) continue;
    const ruler = rulerAt(line[0]);
    const mapped = Array.from({ length: line.length - 1 }, () => readTags(tags));
    const part = parts.at(-1);
    const near = (point: LonLat) =>
      Math.min(ruler.distance(point, line[0]), ruler.distance(point, line.at(-1)!));
    if (
      !part ||
      Math.min(near(part.line.at(-1)!), part.ways === 1 ? near(part.line[0]) : Infinity) > GAP
    ) {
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
  const lengths = parts.map(({ line }) => lengthOf(line));
  return parts[lengths.indexOf(Math.max(...lengths))] ?? { line: [], mapped: [] };
}

const flatten = (part: RoutePart): Way[] =>
  isWay(part) ? [part] : (part.ways ?? part.main ?? part.forward ?? []).flatMap(flatten);

const loadLine = once(async (id: number) => {
  const answer = await find(`${HIKES}/details/relation/${id}`);
  if (!answer) return null;
  const { route }: { route: Part & { length: number } } = await answer.json();
  return { ...follow(flatten(route)), long: route.length > LONG };
});

/** Rates a hike, either in full or as a quick outline, or gives `null` when it has no line. */
export async function loadHike(id: number, outline: boolean): Promise<Track | null> {
  const found = await loadLine(id);
  if (!found || found.line.length < 2) return null;
  const { line, mapped, long } = found;
  if (outline)
    return analyze(
      line,
      long ? distantRelief : roughRelief,
      (segment) => mapped[segment],
      long ? LONG_SPACING : SPACING,
    );
  return analyzeLong(line, relief, (_, first) => (segment) => mapped[first + segment]);
}
