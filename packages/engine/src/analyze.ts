import { EXPOSURE_MARGIN, exposureAlong } from "./exposure.ts";
import { mix } from "./numbers.ts";
import type { Heights, Relief } from "./relief.ts";
import { distancesAlong, rulerAt } from "./ruler.ts";
import {
  join,
  type LonLat,
  middleOf,
  type Point,
  type Track,
  type Trail,
  UNKNOWN,
  YES,
} from "./track.ts";

/**
 * Furthest between two points of a rated way, in meters. Its levels change no more often, and other
 * trails join it there. Exposure reads every pixel in between.
 */
export const SPACING = 12;
/**
 * Elevations are averaged this far on both sides, in meters, to hide the noise of the relief. It
 * changes nothing for points that are further apart.
 */
const SMOOTHING = 20;

/** What a map says about a stretch of trail. */
export interface Mapped {
  kind: Trail["kind"];
  grade?: number;
  visibility?: number;
  equipped?: boolean;
}

/** A line in segments short enough to be rated. */
interface Dense {
  points: LonLat[];
  /** The segment of the line that each one comes from. */
  origin: number[];
}

/** Splits long segments, and leaves out those without any length, which lead nowhere. */
export function densify(line: LonLat[], spacing = SPACING): Dense {
  const ruler = rulerAt(line[0]);
  const points: LonLat[] = [line[0]];
  const origin: number[] = [];
  for (let i = 1; i < line.length; i++) {
    const [from, to] = [line[i - 1], line[i]];
    const length = ruler.distance(from, to);
    // A line of a single place still has one.
    if (!length && (origin.length || i < line.length - 1)) continue;
    const parts = Math.max(1, Math.ceil(length / spacing));
    for (let part = 1; part <= parts; part++) {
      const t = part / parts;
      points.push([mix(from[0], to[0], t), mix(from[1], to[1], t)]);
      origin.push(i - 1);
    }
  }
  return { points, origin };
}

function smooth(values: number[], distances: number[]) {
  let start = 0;
  let end = 0;
  let sum = 0;
  return values.map((_, i) => {
    while (end < values.length && distances[end] <= distances[i] + SMOOTHING) sum += values[end++];
    while (distances[start] < distances[i] - SMOOTHING) sum -= values[start++];
    return sum / (end - start);
  });
}

/** Tells what the map says about a segment, from its number or from its middle. */
type Describe = (segment: number, middle: LonLat) => Mapped | undefined;

/**
 * Rates every stretch of a line from the relief and from what the map says about each segment.
 * Without relief, only the map is used.
 */
export function judge(
  { points, origin }: Dense,
  heights: Heights | null,
  describe: Describe = () => undefined,
): Track {
  const elevations = heights
    ? smooth(points.map(heights.elevation), distancesAlong(points))
    : points.map(() => 0);
  const track: Track = {
    points: points.map(([lon, lat], i): Point => [lon, lat, elevations[i]]),
    grade: "",
    left: "",
    right: "",
    mapped: "",
    coarse: "",
    visibility: "",
    equipped: "",
  };
  origin.forEach((segment, i) => {
    const [from, to] = [points[i], points[i + 1]];
    const middle = middleOf(from, to);
    const { kind, grade, visibility, equipped }: Mapped = describe(segment, middle) ?? {
      kind: "path",
    };
    const exposure = heights
      ? exposureAlong(heights, from, to)
      : { left: 0, right: 0, mapped: 0, whole: false };
    const fine = exposure.whole && !!heights?.isFine(middle);
    // A coarse relief, or a part of a fall, can prove a drop, but never that there is none.
    const known = (level: number) => (fine || level ? level : UNKNOWN);
    const wide = kind === "road" || kind === "track";

    track.grade += grade ?? (wide ? 1 : UNKNOWN);
    track.left += known(exposure.left);
    track.right += known(exposure.right);
    track.mapped += known(exposure.mapped);
    track.coarse += fine ? 0 : YES;
    track.visibility += visibility ?? (wide ? 1 : UNKNOWN);
    track.equipped += equipped ? YES : 0;
  });
  return track;
}

/** The same with the relief around the line, which it loads. */
export async function analyze(
  line: LonLat[],
  relief: Relief,
  describe?: Describe,
  spacing?: number,
): Promise<Track> {
  const dense = densify(line, spacing);
  return judge(dense, await relief.near(dense.points, EXPOSURE_MARGIN), describe);
}

/**
 * Longest part of a line that is rated at once, in meters, so that the fine relief of a long walk
 * is never in memory as a whole.
 */
const PART = 10_000;

/**
 * The same for a line of any length, part by part. What the map says is asked for each part, with
 * the number of its first segment.
 */
export async function analyzeLong(
  line: LonLat[],
  relief: Relief,
  describe: (part: LonLat[], first: number) => Describe | Promise<Describe>,
): Promise<Track> {
  const distances = distancesAlong(line);
  const parts: Track[] = [];
  for (let from = 0; from < line.length - 1;) {
    const beyond = distances.findIndex((distance) => distance > distances[from] + PART);
    const to = beyond < 0 ? line.length - 1 : Math.max(beyond - 1, from + 1);
    const part = line.slice(from, to + 1);
    parts.push(await analyze(part, relief, await describe(part, from)));
    from = to;
  }
  return join(parts);
}
