import CheapRuler from "cheap-ruler";
import { EXPOSURE_MARGIN, exposureAround } from "./exposure.ts";
import type { Relief } from "./relief.ts";
import { type LonLat, type Point, type Track, type Trail, UNKNOWN } from "./track.ts";

/** Longest segment kept, in metres. */
const SPACING = 12;
/** Elevations are averaged this far on both sides, in metres, to hide the noise of the relief. */
const SMOOTHING = 20;
/** Stretch over which the slope is measured, in metres. Shorter, it would mostly show the errors of the mapped line. */
const SLOPE_SPAN = 60;
/** The relief alone cannot tell T5 and T6 apart from T4. */
const MAX_ESTIMATE = 4;

/** What a map says about a stretch of trail. */
export interface Mapped {
  kind: Trail["kind"];
  grade?: number;
  visibility?: number;
  equipped?: boolean;
}

/** Splits long segments. `origin[i]` is the segment of `line` that new segment `i` comes from. */
export function densify(line: LonLat[], ruler: CheapRuler) {
  const points: LonLat[] = [line[0]];
  const origin: number[] = [];
  for (let i = 1; i < line.length; i++) {
    const [from, to] = [line[i - 1], line[i]];
    const parts = Math.max(1, Math.ceil(ruler.distance(from, to) / SPACING));
    for (let part = 1; part <= parts; part++) {
      const t = part / parts;
      points.push([from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t]);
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

/** Slope around every segment. */
function slopesOf(elevations: number[], distances: number[]) {
  let start = 0;
  let end = 0;
  return elevations.slice(1).map((_, i) => {
    const middle = (distances[i] + distances[i + 1]) / 2;
    while (start < i && distances[start + 1] <= middle - SLOPE_SPAN / 2) start++;
    end = Math.max(end, i + 1);
    while (end < distances.length - 1 && distances[end] < middle + SLOPE_SPAN / 2) end++;
    return Math.abs(elevations[end] - elevations[start]) / (distances[end] - distances[start] || 1);
  });
}

function estimateGrade(slope: number, exposure: number) {
  const bySlope = [0.3, 0.5, 0.75].filter((limit) => slope >= limit).length;
  return Math.min(MAX_ESTIMATE, 1 + Math.max(bySlope, exposure - 1));
}

/**
 * Rates every stretch of a line from the relief and from what the map says about each segment.
 * `origin` links the segments of the result to those of `line`.
 */
export async function analyse(
  line: LonLat[],
  relief: Relief,
  describe: (segment: number, middle: LonLat) => Mapped | undefined = () => undefined,
): Promise<{ track: Track; origin: number[] }> {
  const ruler = new CheapRuler(line[0][1], "meters");
  const { points, origin } = densify(line, ruler);
  await relief.prepare(points, EXPOSURE_MARGIN);

  const distances = [0];
  for (let i = 1; i < points.length; i++) distances.push(distances[i - 1] + ruler.distance(points[i - 1], points[i]));
  const elevations = smooth(points.map((point) => relief.elevation(point)), distances);

  const slopes = slopesOf(elevations, distances);

  const track: Track = {
    points: points.map(([lon, lat], i): Point => [lon, lat, elevations[i]]),
    grade: "",
    source: "",
    left: "",
    right: "",
    mapped: "",
    coarse: "",
    visibility: "",
    equipped: "",
  };
  origin.forEach((segment, i) => {
    const [from, to] = [points[i], points[i + 1]];
    const middle: LonLat = [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2];
    const { kind, grade, visibility, equipped }: Mapped = describe(segment, middle) ?? { kind: "path" };
    const fine = relief.isFine(middle);
    const exposure = exposureAround(relief, ruler, middle, ruler.bearing(from, to));
    // A coarse relief can prove a drop, but never that there is none.
    const known = (level: number) => (fine || level ? level : UNKNOWN);
    const estimate = estimateGrade(slopes[i], exposure.mapped);
    const wide = kind === "road" || kind === "track";

    track.grade += grade ?? (wide ? 1 : estimate);
    track.source += grade ? (estimate - grade >= 2 ? "d" : "o") : wide ? "r" : "e";
    track.left += known(exposure.left);
    track.right += known(exposure.right);
    track.mapped += known(exposure.mapped);
    track.coarse += fine ? 0 : 1;
    track.visibility += visibility ?? (wide ? 1 : UNKNOWN);
    track.equipped += equipped ? 1 : 0;
  });
  return { track, origin };
}
