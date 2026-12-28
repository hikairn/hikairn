import type { Heights } from "./relief.ts";
import type { LonLat } from "./track.ts";

/** Starting values, to be calibrated against real hikes. Lengths are in metres. */
export const exposureRules = {
  /** Heights of fall that start levels E1, E2, E3 and E4. */
  levels: [2, 5, 15, 50],
  /** Slope above which a person keeps sliding, in degrees. */
  slidingSlope: 35,
  /** Gentle ground that can be crossed between the trail and the edge. */
  reach: 6,
  /** Possible error in the position of a mapped trail. */
  trackError: 10,
  step: 3,
};

/** Furthest distance from the trail at which elevations are read, in metres. */
export const EXPOSURE_MARGIN = 150;

/** Elevation some metres east and north of a point. */
type Read = (east: number, north: number) => number;

/** Height lost along the steepest descent before the ground is gentle enough to stop. */
function fallHeight(read: Read, x: number, y: number): number {
  const { levels, slidingSlope, reach, step } = exposureRules;
  const steep = Math.tan((slidingSlope * Math.PI) / 180) * step;
  let elevation = read(x, y);
  let crossed = 0;
  let fall = 0;
  while (fall < levels.at(-1)!) {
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

const toLevel = (fall: number) => exposureRules.levels.filter((height) => fall >= height).length;

export interface Exposure {
  left: number;
  right: number;
  mapped: number;
}

/** Exposure on both sides of a point, for someone walking along `bearing` (degrees). */
export function exposureAround(heights: Heights, point: LonLat, bearing: number): Exposure {
  const { trackError, step } = exposureRules;
  const angle = (bearing * Math.PI) / 180;
  const read = heights.around(point);

  /** Some metres to the right of the point. */
  const aside = (metres: number) => [Math.cos(angle) * metres, -Math.sin(angle) * metres] as const;
  const sideLevel = (shift: number, side: 1 | -1) => {
    const edge = aside(shift + side * step);
    return read(...edge) > read(...aside(shift)) ? 0 : toLevel(fallHeight(read, ...edge));
  };
  const shifts = [0, -trackError, trackError];
  const left = shifts.map((shift) => sideLevel(shift, -1));
  const right = shifts.map((shift) => sideLevel(shift, 1));
  return { left: Math.max(...left), right: Math.max(...right), mapped: Math.max(left[0], right[0]) };
}
