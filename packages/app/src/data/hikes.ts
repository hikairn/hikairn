import { analyse, type Bounds, boundsOf, type LonLat, type Mapped, readTags, type Tags, type Track } from "@rando/engine";
import CheapRuler from "cheap-ruler";
import pLimit from "p-limit";
import { getJson, once } from "./fetch.ts";
import { distantRelief, relief, roughRelief } from "./relief.ts";

const API = "https://hiking.waymarkedtrails.org/api/v1";
const MERCATOR = 20037508.34;
/** International hikes cross whole countries and weigh several megabytes each. */
const TOO_LONG = "INT";
/** Hikes that the service names at once, at most, starting with the longest ones. */
const MOST = 100;
/** Hikes whose outlines are asked for at once. */
const TOGETHER = 200;
/** Side of the smallest area that is searched on its own, in metres at the equator. */
const SMALLEST = 5000;
/** Areas that are remembered. */
const KEPT = 8;
/** Ways further apart than this belong to different parts of a hike, in metres. */
const GAP = 60;
/** Walks of several days are rated on a lighter relief, and those that cross countries are left out. In metres. */
const LONG = 50_000;
const LONGEST = 300_000;
/** Requests at the same time, to stay light on a volunteer service. */
const queue = pLimit(6);

export interface Hike {
  id: number;
  name: string;
  /** Its parts in the area where it was found. */
  lines: { points: LonLat[]; bounds: Bounds }[];
}

type Box = [west: number, south: number, east: number, north: number];
interface Name {
  id: number;
  name?: string;
  ref?: string;
  group: string;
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

function toMercator([lon, lat]: LonLat): [number, number] {
  return [(lon * MERCATOR) / 180, (Math.log(Math.tan(((90 + lat) * Math.PI) / 360)) / Math.PI) * MERCATOR];
}
function toLonLat([x, y]: [number, number]): LonLat {
  return [(x * 180) / MERCATOR, (Math.atan(Math.sinh((y / MERCATOR) * Math.PI)) * 180) / Math.PI];
}

/** Names of the hikes of an area. When there are too many for one answer, each quarter is asked for. */
async function namesIn([west, south, east, north]: Box): Promise<Name[]> {
  const { results } = await queue(() => getJson<{ results: Name[] }>(`${API}/list/by_area?bbox=${[west, south, east, north].map(Math.round)}&limit=${MOST}`));
  if (results.length < MOST || east - west < SMALLEST) return results;
  const [middle, centre] = [(west + east) / 2, (south + north) / 2];
  const quarters: Box[] = [[west, south, middle, centre], [middle, south, east, centre], [west, centre, middle, north], [middle, centre, east, north]];
  return (await Promise.all(quarters.map(namesIn))).flat();
}

/** Marked hikes of an area, with their outlines there. */
export const listHikes = once(async ([west, south, east, north]: Bounds): Promise<Hike[]> => {
  const box: Box = [...toMercator([west, south]), ...toMercator([east, north])];
  const names = new Map((await namesIn(box)).filter(({ name, ref, group }) => group !== TOO_LONG && /\p{L}/u.test(name ?? ref ?? "")).map((name) => [name.id, name]));
  const ids = [...names.keys()];
  const groups = Array.from({ length: Math.ceil(ids.length / TOGETHER) }, (_, i) => ids.slice(i * TOGETHER, (i + 1) * TOGETHER));
  const answers = await Promise.all(groups.map((group) => queue(() => getJson<{ features: { id: number; geometry: Outline }[] }>(
    `${API}/list/segments?bbox=${box.map(Math.round)}&relations=${group}`,
  ))));
  return answers.flatMap(({ features }) => features).map(({ id, geometry }) => {
    const { name, ref } = names.get(id)!;
    const parts = geometry.type === "LineString" ? [geometry.coordinates] : geometry.coordinates;
    return { id, name: name ?? ref!, lines: parts.map((part) => part.map(toLonLat)).map((points) => ({ points, bounds: boundsOf(points) })) };
  });
}, KEPT);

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
  if (route.length > LONGEST) throw new Error(`Hike ${id} is too long`);
  return { ...follow(flatten(route)), long: route.length > LONG };
}));

/** Rates a hike, either in full or as a quick outline for a list. */
export async function loadHike(id: number, outline: boolean): Promise<Track> {
  const { line, mapped, long } = await loadLine(id);
  if (line.length < 2) throw new Error(`Hike ${id} has no line`);
  const [light, full] = long ? [distantRelief, roughRelief] : [roughRelief, relief];
  return (await analyse(line, outline ? light : full, (segment) => mapped[segment])).track;
}
