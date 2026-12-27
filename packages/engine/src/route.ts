import CheapRuler from "cheap-ruler";
import KDBush from "kdbush";
import createGraph from "ngraph.graph";
import { aStar } from "ngraph.path";
import type { Mapped } from "./analyse.ts";
import { exposureAt, join, type LonLat, slice, type Track, type Trail, UNKNOWN } from "./track.ts";

export interface Limits {
  grade: number;
  exposure: number;
}

/** A point of a trail, by index. */
export interface Stop {
  trail: Trail;
  index: number;
}

export type RouteResult =
  | { status: "found"; track: Track }
  /** The least demanding way there, with the limits it would need. */
  | { status: "blocked"; track: Track; needs: Limits }
  | { status: "unreachable" };

/** Cost multiplier that makes a forbidden stretch the last resort. */
const FORBIDDEN = 1000;
/** Trails that end this close to another one are connected to it, in metres. A little over half the spacing of points. */
export const SAME_PLACE = 7;

/** Finds trails near a point, and where trails meet. */
export class TrailIndex {
  readonly trails: Trail[];
  private ruler: CheapRuler;
  private stops: Stop[];
  private tree: KDBush;

  constructor(trails: Trail[]) {
    this.trails = trails;
    this.ruler = new CheapRuler(trails[0]?.points[0][1] ?? 0, "meters");
    this.stops = trails.flatMap((trail) => trail.points.map((_, index) => ({ trail, index })));
    this.tree = new KDBush(this.stops.length);
    for (const { trail, index } of this.stops) this.tree.add(...this.toMetres(trail.points[index]));
    this.tree.finish();
  }

  private toMetres([lon, lat]: readonly number[]): [number, number] {
    return [lon * this.ruler.kx, lat * this.ruler.ky];
  }

  /** Closest point of every trail within reach. */
  private around(point: readonly number[], within: number) {
    const [x, y] = this.toMetres(point);
    const closest = new Map<Trail, { stop: Stop; distance: number }>();
    for (const id of this.tree.within(x, y, within)) {
      const stop = this.stops[id];
      const [stopX, stopY] = this.toMetres(stop.trail.points[stop.index]);
      const distance = Math.hypot(stopX - x, stopY - y);
      if (distance < (closest.get(stop.trail)?.distance ?? Infinity)) closest.set(stop.trail, { stop, distance });
    }
    return [...closest.values()].sort((a, b) => a.distance - b.distance);
  }

  nearest(point: LonLat, within: number): Stop | undefined {
    return this.around(point, within)[0]?.stop;
  }

  /** What the map says at a point, taken from the closest trail. */
  describe(point: LonLat, within = 25): Mapped | undefined {
    const stop = this.nearest(point, within);
    if (!stop) return;
    const { trail } = stop;
    const segment = Math.min(stop.index, trail.grade.length - 1);
    return {
      kind: trail.kind,
      grade: "od".includes(trail.source[segment]) ? +trail.grade[segment] : undefined,
      visibility: trail.visibility[segment] === UNKNOWN ? undefined : +trail.visibility[segment],
      equipped: trail.equipped[segment] === "1",
    };
  }

  /** Pairs of stops where one can step from a trail to another: at the ends of trails, and at the points they share. */
  junctions(): [Stop, Stop][] {
    const pairs: [Stop, Stop][] = [];
    for (const trail of this.trails) for (const index of [0, trail.points.length - 1]) {
      for (const { stop } of this.around(trail.points[index], SAME_PLACE)) {
        if (stop.trail !== trail) pairs.push([{ trail, index }, stop]);
      }
    }
    const shared = Map.groupBy(this.stops, ({ trail, index }) => trail.points[index].slice(0, 2).join());
    for (const [first, ...others] of shared.values()) for (const other of others) pairs.push([first, other]);
    return pairs;
  }
}

/** Stretch of trail between two graph nodes. */
interface Link {
  trail: Trail;
  start: string;
  from: number;
  to: number;
  length: number;
  grade: number;
  exposure: number;
}

const nodeOf = ({ trail, index }: Stop) => `${trail.id}:${index}`;

function buildGraph(index: TrailIndex, stops: Stop[]) {
  /** Links without data step from a trail to another. */
  const graph = createGraph<undefined, Link | null>({ multigraph: true });
  const ruler = new CheapRuler(stops[0].trail.points[0][1], "meters");
  const junctions = index.junctions();
  const cuts = new Map(index.trails.map((trail) => [trail.id, new Set([0, trail.points.length - 1])]));
  for (const { trail, index } of [...stops, ...junctions.flat()]) cuts.get(trail.id)!.add(index);

  for (const trail of index.trails) {
    const ordered = [...cuts.get(trail.id)!].sort((a, b) => a - b);
    for (let i = 1; i < ordered.length; i++) {
      const [from, to] = [ordered[i - 1], ordered[i]];
      const start = nodeOf({ trail, index: from });
      const link: Link = { trail, start, from, to, length: 0, grade: 0, exposure: 0 };
      for (let segment = from; segment < to; segment++) {
        const [[lonA, latA], [lonB, latB]] = [trail.points[segment], trail.points[segment + 1]];
        link.length += ruler.distance([lonA, latA], [lonB, latB]);
        link.grade = Math.max(link.grade, +trail.grade[segment]);
        link.exposure = Math.max(link.exposure, exposureAt(trail, segment) ?? 0);
      }
      graph.addLink(start, nodeOf({ trail, index: to }), link);
    }
  }
  for (const [a, b] of junctions) graph.addLink(nodeOf(a), nodeOf(b), null);
  return graph;
}

/** Shortest route through the stops that stays within the limits. */
export function findRoute(index: TrailIndex, stops: Stop[], limits: Limits): RouteResult {
  const graph = buildGraph(index, stops);
  const cost = (link: Link | null) => {
    if (!link) return SAME_PLACE;
    const excess = Math.max(0, link.grade - limits.grade) + Math.max(0, link.exposure - limits.exposure);
    return link.length * (excess ? FORBIDDEN * excess : 1);
  };
  const finder = aStar<undefined, Link | null>(graph, { distance: (_from, _to, link) => cost(link.data) });

  const needs = { ...limits };
  const pieces: Track[] = [];
  for (let i = 1; i < stops.length; i++) {
    const nodes = finder.find(nodeOf(stops[i - 1]), nodeOf(stops[i])).reverse();
    if (!nodes.length) return { status: "unreachable" };
    for (let n = 1; n < nodes.length; n++) {
      const [from, to] = [nodes[n - 1].id, nodes[n].id];
      const links: (Link | null)[] = [];
      graph.forEachLinkedNode(from, (node, { data }) => { if (node.id === to) links.push(data); }, false);
      const link = links.reduce((best, other) => (cost(other) < cost(best) ? other : best));
      if (!link) continue;
      const { trail } = link;
      pieces.push(link.start === from ? slice(trail, link.from, link.to) : slice(trail, link.to, link.from));
      needs.grade = Math.max(needs.grade, link.grade);
      needs.exposure = Math.max(needs.exposure, link.exposure);
    }
  }
  if (!pieces.length) return { status: "unreachable" };
  const track = join(pieces);
  const allowed = needs.grade === limits.grade && needs.exposure === limits.exposure;
  return allowed ? { status: "found", track } : { status: "blocked", track, needs };
}
