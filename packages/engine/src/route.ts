import type CheapRuler from "cheap-ruler";
import KDBush from "kdbush";
import createGraph from "ngraph.graph";
import { aStar } from "ngraph.path";
import { type Mapped, SPACING } from "./analyze.ts";
import { rulerAt } from "./ruler.ts";
import {
  exposureAt,
  join,
  levelIn,
  type LonLat,
  segmentAt,
  slice,
  type Track,
  type Trail,
  YES,
} from "./track.ts";

export interface Limits {
  grade: number;
  exposure: number;
}

/** A point of a trail, by index. */
interface Stop {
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
/**
 * The same for a stretch that nobody graded, which may be harder than what is wanted: how many
 * times longer a graded way can be before this one is taken.
 */
const UNGRADED = 3;
/**
 * Trails that end this close to another one are connected to it, in meters. Points are further
 * apart, so it takes a little over half of that.
 */
const SAME_PLACE = SPACING / 2 + 1;
/** Furthest that a line can be from the trail that describes it, in meters. */
export const BESIDE = 25;

/** Finds trails near a point, and where trails meet. */
export class TrailIndex {
  readonly trails: Trail[];
  private ruler: CheapRuler;
  private stops: Stop[];
  private tree: KDBush;
  private pairs?: [Stop, Stop][];
  private links?: Map<Trail, Trail[]>;

  constructor(trails: Trail[]) {
    this.trails = trails;
    this.ruler = rulerAt(trails[0]?.points[0] ?? [0, 0]);
    this.stops = trails.flatMap((trail) => trail.points.map((_, index) => ({ trail, index })));
    this.tree = new KDBush(this.stops.length);
    for (const { trail, index } of this.stops) this.tree.add(...this.toMeters(trail.points[index]));
    this.tree.finish();
  }

  private toMeters([lon, lat]: readonly number[]): [number, number] {
    return [lon * this.ruler.kx, lat * this.ruler.ky];
  }

  /** Closest point of every trail within reach. */
  private around(point: readonly number[], within: number) {
    const [x, y] = this.toMeters(point);
    const closest = new Map<Trail, { stop: Stop; distance: number }>();
    for (const id of this.tree.within(x, y, within)) {
      const stop = this.stops[id];
      const [stopX, stopY] = this.toMeters(stop.trail.points[stop.index]);
      const distance = Math.hypot(stopX - x, stopY - y);
      if (distance < (closest.get(stop.trail)?.distance ?? Infinity))
        closest.set(stop.trail, { stop, distance });
    }
    return [...closest.values()].sort((a, b) => a.distance - b.distance);
  }

  nearest(point: LonLat, within: number): Stop | undefined {
    return this.around(point, within)[0]?.stop;
  }

  /**
   * The closest trail from which one can go further than this distance, or the closest one if there
   * is none.
   */
  nearestWayOut(point: LonLat, within: number): Stop | undefined {
    const stops = this.around(point, within).map(({ stop }) => stop);
    return stops.find(({ trail }) => this.leaves(trail, point, within)) ?? stops[0];
  }

  /** Whether trails that touch each other lead from one of them out of a circle. */
  private leaves(first: Trail, center: LonLat, within: number) {
    const [x, y] = this.toMeters(center);
    const seen = new Set([first]);
    for (const trail of seen) {
      for (const point of trail.points) {
        const [px, py] = this.toMeters(point);
        if (Math.hypot(px - x, py - y) > within) return true;
      }
      for (const next of this.linked.get(trail) ?? []) seen.add(next);
    }
    return false;
  }

  /** Trails that one can step to from each trail. */
  private get linked() {
    if (!this.links) {
      this.links = new Map();
      for (const [{ trail: a }, { trail: b }] of this.junctions()) {
        for (const [from, to] of [
          [a, b],
          [b, a],
        ]) {
          const known = this.links.get(from);
          if (known) known.push(to);
          else this.links.set(from, [to]);
        }
      }
    }
    return this.links;
  }

  /** What the map says at a point, taken from the closest trail. */
  describe(point: LonLat): Mapped | undefined {
    const stop = this.nearest(point, BESIDE);
    if (!stop) return;
    const { trail } = stop;
    const segment = segmentAt(trail, stop.index);
    return {
      kind: trail.kind,
      grade: levelIn(trail.grade, segment) ?? undefined,
      visibility: levelIn(trail.visibility, segment) ?? undefined,
      equipped: trail.equipped[segment] === YES,
    };
  }

  /**
   * Pairs of stops where one can step from a trail to another: at the ends of trails, and at the
   * points they share.
   */
  junctions(): [Stop, Stop][] {
    return (this.pairs ??= this.findJunctions());
  }

  private findJunctions() {
    const pairs: [Stop, Stop][] = [];
    for (const trail of this.trails)
      for (const index of [0, trail.points.length - 1]) {
        for (const { stop } of this.around(trail.points[index], SAME_PLACE)) {
          if (stop.trail !== trail) pairs.push([{ trail, index }, stop]);
        }
      }
    const shared = Map.groupBy(this.stops, ({ trail, index }) =>
      trail.points[index].slice(0, 2).join(),
    );
    for (const [first, ...others] of shared.values())
      for (const other of others) pairs.push([first, other]);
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
  /** Length that nobody graded. */
  ungraded: number;
  grade: number;
  exposure: number;
}

const nodeOf = ({ trail, index }: Stop) => `${trail.id}:${index}`;

/** The trails of an index as a graph. It is built once, then cut wherever a route stops. */
class Network {
  /** Links without data step from a trail to another. */
  readonly graph = createGraph<undefined, Link | null>({ multigraph: true });
  private ruler: CheapRuler;
  private cuts: Map<string, number[]>;

  constructor(index: TrailIndex) {
    this.ruler = rulerAt(index.trails[0].points[0]);
    const junctions = index.junctions();
    const cuts = new Map(
      index.trails.map((trail) => [trail.id, new Set([0, trail.points.length - 1])]),
    );
    for (const { trail, index } of junctions.flat()) cuts.get(trail.id)!.add(index);
    this.cuts = new Map([...cuts].map(([id, places]) => [id, [...places].sort((a, b) => a - b)]));
    for (const trail of index.trails) {
      const places = this.cuts.get(trail.id)!;
      for (let i = 1; i < places.length; i++) this.link(trail, places[i - 1], places[i]);
    }
    for (const [a, b] of junctions) this.graph.addLink(nodeOf(a), nodeOf(b), null);
  }

  private link(trail: Trail, from: number, to: number) {
    const start = nodeOf({ trail, index: from });
    const link: Link = { trail, start, from, to, length: 0, ungraded: 0, grade: 0, exposure: 0 };
    for (let segment = from; segment < to; segment++) {
      const [[lonA, latA], [lonB, latB]] = [trail.points[segment], trail.points[segment + 1]];
      const length = this.ruler.distance([lonA, latA], [lonB, latB]);
      link.length += length;
      const grade = levelIn(trail.grade, segment);
      if (grade === null) link.ungraded += length;
      else link.grade = Math.max(link.grade, grade);
      link.exposure = Math.max(link.exposure, exposureAt(trail, segment) ?? 0);
    }
    this.graph.addLink(start, nodeOf({ trail, index: to }), link);
  }

  /**
   * Lets routes start and end at a point. The stretch that it cuts stays, as going through is the
   * same as going past.
   */
  cut({ trail, index }: Stop) {
    const places = this.cuts.get(trail.id)!;
    if (places.includes(index)) return;
    const next = places.findIndex((place) => place > index);
    this.link(trail, places[next - 1], index);
    this.link(trail, index, places[next]);
    places.splice(next, 0, index);
  }
}

const networks = new WeakMap<TrailIndex, Network>();
function networkOf(index: TrailIndex) {
  const network = networks.get(index) ?? new Network(index);
  networks.set(index, network);
  return network;
}

/** Shortest way from a stop to another that stays within the limits. */
export function findRoute(index: TrailIndex, from: Stop, to: Stop, limits: Limits): RouteResult {
  const network = networkOf(index);
  for (const stop of [from, to]) network.cut(stop);
  const { graph } = network;
  const cost = (link: Link | null) => {
    if (!link) return SAME_PLACE;
    const excess =
      Math.max(0, link.grade - limits.grade) + Math.max(0, link.exposure - limits.exposure);
    return excess ? link.length * FORBIDDEN * excess : link.length + link.ungraded * (UNGRADED - 1);
  };
  const finder = aStar<undefined, Link | null>(graph, {
    distance: (_from, _to, link) => cost(link.data),
  });

  const needs = { ...limits };
  const pieces: Track[] = [];
  const nodes = finder.find(nodeOf(from), nodeOf(to)).reverse();
  for (let n = 1; n < nodes.length; n++) {
    const [start, end] = [nodes[n - 1].id, nodes[n].id];
    const links: (Link | null)[] = [];
    graph.forEachLinkedNode(
      start,
      (node, { data }) => {
        if (node.id === end) links.push(data);
      },
      false,
    );
    const link = links.reduce((best, other) => (cost(other) < cost(best) ? other : best));
    if (!link) continue;
    const { trail } = link;
    pieces.push(
      link.start === start ? slice(trail, link.from, link.to) : slice(trail, link.to, link.from),
    );
    needs.grade = Math.max(needs.grade, link.grade);
    needs.exposure = Math.max(needs.exposure, link.exposure);
  }
  if (!pieces.length) return { status: "unreachable" };
  const track = join(pieces);
  const allowed = needs.grade === limits.grade && needs.exposure === limits.exposure;
  return allowed ? { status: "found", track } : { status: "blocked", track, needs };
}
