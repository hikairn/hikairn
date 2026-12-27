import { analyse, type Bounds, type LonLat, type Mapped, readTags, type Tags, type Track } from "@rando/engine";
import CheapRuler from "cheap-ruler";
import pLimit from "p-limit";
import { getJson, once } from "./fetch.ts";
import { distantRelief, relief, roughRelief } from "./relief.ts";

const API = "https://hiking.waymarkedtrails.org/api/v1";
const MERCATOR = 20037508.34;
/** Local hikes, then regional and national ones. International ones cross whole countries and weigh several megabytes each. */
const GROUPS = ["LOC", "REG", "NAT"];
/** Ways further apart than this belong to different parts of a hike, in metres. */
const GAP = 60;
/** Walks of several days are rated on a lighter relief, and those that cross countries are left out. In metres. */
const LONG = 50_000;
const LONGEST = 300_000;
/** Requests at the same time, to stay light on a volunteer service. */
const queue = pLimit(6);

export interface HikeName {
  id: number;
  name: string;
}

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

/** Marked hikes of an area, the most local first. */
export async function listHikes([west, south, east, north]: Bounds): Promise<HikeName[]> {
  const bbox = [...toMercator([west, south]), ...toMercator([east, north])].map(Math.round).join();
  const { results } = await getJson<{ results: { id: number; name?: string; ref?: string; group: string }[] }>(
    `${API}/list/by_area?bbox=${bbox}&limit=100`,
  );
  return results
    .filter(({ name, ref, group }) => GROUPS.includes(group) && /\p{L}/u.test(name ?? ref ?? ""))
    .sort((a, b) => GROUPS.indexOf(a.group) - GROUPS.indexOf(b.group))
    .map(({ id, name, ref }) => ({ id, name: name ?? ref! }));
}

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
