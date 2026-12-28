import CheapRuler from "cheap-ruler";
import FlatQueue from "flatqueue";
import KDBush from "kdbush";
import { densify } from "./analyse.ts";
import { SAME_PLACE } from "./route.ts";
import type { LonLat } from "./track.ts";

/** Longest walk along roads between two trails, in metres. */
const REACH = 1500;

/** Finds the stretches of road that continue trails: from each trail that stops on a road to the closest others. */
export function linkTrails(trails: LonLat[][], roads: LonLat[][]): LonLat[][] {
  if (!trails.length || !roads.length) return [];
  const ruler = new CheapRuler(roads[0][0][1], "meters");
  const indexOf = (points: LonLat[]) => {
    const tree = new KDBush(points.length);
    for (const [lon, lat] of points) tree.add(lon * ruler.kx, lat * ruler.ky);
    tree.finish();
    return ([lon, lat]: LonLat) => tree.within(lon * ruler.kx, lat * ruler.ky, SAME_PLACE);
  };

  // Roads share a node where they share a point.
  const points: LonLat[] = [];
  const nodes = new Map<string, number>();
  const nodeOf = (point: LonLat) => {
    const key = point.map((degrees) => degrees.toFixed(6)).join();
    if (!nodes.has(key)) nodes.set(key, points.push(point) - 1);
    return nodes.get(key)!;
  };
  const lines = roads.map((road) => densify(road, ruler).points.map(nodeOf));
  const neighbours = points.map(() => new Map<number, number>());
  const connect = (a: number, b: number) => {
    const length = ruler.distance(points[a], points[b]);
    neighbours[a].set(b, length);
    neighbours[b].set(a, length);
  };
  const roadsNear = indexOf(points);
  for (const line of lines) {
    for (let i = 1; i < line.length; i++) connect(line[i - 1], line[i]);
    for (const end of [line[0], line.at(-1)!]) for (const node of roadsNear(points[end])) if (node !== end) connect(end, node);
  }

  const owners: number[] = [];
  const trailsNear = indexOf(trails.flatMap((trail, i) => {
    const dense = densify(trail, ruler).points;
    owners.push(...dense.map(() => i));
    return dense;
  }));
  const ends = new Set(trails.flatMap((trail, i) => [trail[0], trail.at(-1)!].flatMap((end) => {
    if (trailsNear(end).some((point) => owners[point] !== i)) return [];
    const near = roadsNear(end).sort((a, b) => ruler.distance(points[a], end) - ruler.distance(points[b], end));
    return near.slice(0, 1);
  })));

  const walks = new Map([...ends].map((start) => {
    const reached = new Map([[start, { length: 0, before: start }]]);
    const queue = new FlatQueue<number>();
    queue.push(start, 0);
    while (queue.length) {
      const walked = queue.peekValue()!;
      const node = queue.pop()!;
      if (walked > reached.get(node)!.length) continue;
      for (const [next, step] of neighbours[node]) {
        const length = walked + step;
        if (length > REACH || length >= (reached.get(next)?.length ?? Infinity)) continue;
        reached.set(next, { length, before: node });
        queue.push(next, length);
      }
    }
    return [start, reached];
  }));

  return [...walks].flatMap(([start, reached]) => {
    const others = [...reached].filter(([node]) => node !== start && ends.has(node))
      .map(([end, { length }]) => ({ end, length })).sort((a, b) => a.length - b.length);
    // No need to join two trails when a third one is closer to both.
    const joined = others.filter(({ end, length }, i) => end > start && length
      && !others.slice(0, i).some((other) => other.length < length && (walks.get(end)!.get(other.end)?.length ?? Infinity) < length));
    return joined.map(({ end }) => {
      const path = [end];
      while (path.at(-1) !== start) path.push(reached.get(path.at(-1)!)!.before);
      return path.map((node) => points[node]);
    });
  });
}
