import { radians, stepOf } from "./numbers.ts";
import type { Heights } from "./relief.ts";
import type { LonLat } from "./track.ts";

/** Heights of fall that start levels E1, E2, E3 and E4, in meters, to be calibrated against real hikes. */
export const FALLS = [2, 5, 15, 50] as const;
/** Distance between two readings on the finest relief, in meters. A coarser one has nothing more to tell in between. */
export const READ_EVERY = 3;
/** Starting values, to be calibrated against real hikes. Lengths are in meters. */
const exposureRules = {
  /** Slope above which a person keeps sliding, in degrees. */
  slidingSlope: 35,
  /** Gentle ground that can be crossed between the trail and the edge. */
  reach: 6,
  /** Possible error in the position of a mapped trail. */
  trackError: 10,
};

/** Furthest distance from the trail at which elevations are read, in meters. */
export const EXPOSURE_MARGIN = 150;

/** Elevation some meters east and north of a point. */
type Read = (east: number, north: number) => number;

/** Height lost along the steepest descent before the ground is gentle enough to stop. */
function fallHeight(read: Read, x: number, y: number, step: number): number {
  const { slidingSlope, reach } = exposureRules;
  const steep = Math.tan(radians(slidingSlope)) * step;
  let elevation = read(x, y);
  let crossed = 0;
  let fall = 0;
  while (fall < FALLS.at(-1)!) {
    const east = read(x + step, y) - read(x - step, y);
    const north = read(x, y + step) - read(x, y - step);
    const norm = Math.hypot(east, north);
    if (!norm) break;
    x -= (east / norm) * step;
    y -= (north / norm) * step;
    const next = read(x, y);
    const drop = elevation - next;
    if (drop >= steep) fall += drop;
    else if (fall || (crossed += step) > reach) break;
    elevation = next;
  }
  return fall;
}

interface Exposure {
  left: number;
  right: number;
  mapped: number;
}

/** Exposure on both sides of a point, for someone walking along `bearing` (degrees). */
export function exposureAround(heights: Heights, point: LonLat, bearing: number): Exposure {
  const { trackError } = exposureRules;
  const step = READ_EVERY * heights.coarseness;
  const angle = radians(bearing);
  const read = heights.around(point);

  /** Some meters to the right of the point. */
  const aside = (meters: number) => [Math.cos(angle) * meters, -Math.sin(angle) * meters] as const;
  const levelsAt = (shift: number) => {
    const height = read(...aside(shift));
    return [-1, 1].map((side) => {
      const edge = aside(shift + side * step);
      return read(...edge) > height ? 0 : stepOf(fallHeight(read, ...edge, step), FALLS);
    });
  };
  const levels = (step < trackError ? [0, -trackError, trackError] : [0]).map(levelsAt);
  const [left, right] = [0, 1].map((side) => levels.map((both) => both[side]));
  return { left: Math.max(...left), right: Math.max(...right), mapped: Math.max(left[0], right[0]) };
}
