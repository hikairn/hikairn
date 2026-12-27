import type CheapRuler from "cheap-ruler";
import type { Relief } from "./relief.ts";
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

/** Height lost along the steepest descent before the ground is gentle enough to stop. */
export function fallHeight(relief: Relief, ruler: CheapRuler, start: LonLat): number {
  const { levels, slidingSlope, reach, step } = exposureRules;
  const steep = Math.tan((slidingSlope * Math.PI) / 180) * step;
  const read = (from: LonLat, east: number, north: number) => relief.elevation(ruler.offset(from, east, north));
  let here = start;
  let elevation = relief.elevation(here);
  let crossed = 0;
  let fall = 0;
  while (fall < levels.at(-1)!) {
    const east = read(here, step, 0) - read(here, -step, 0);
    const north = read(here, 0, step) - read(here, 0, -step);
    const norm = Math.hypot(east, north);
    if (!norm) break;
    here = ruler.offset(here, (-east / norm) * step, (-north / norm) * step);
    const next = relief.elevation(here);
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
export function exposureAround(relief: Relief, ruler: CheapRuler, point: LonLat, bearing: number): Exposure {
  const { trackError, step } = exposureRules;
  const angle = (bearing * Math.PI) / 180;
  const aside = (from: LonLat, metres: number): LonLat =>
    ruler.offset(from, Math.cos(angle) * metres, -Math.sin(angle) * metres);

  const sideLevel = (centre: LonLat, side: 1 | -1) => {
    const start = aside(centre, side * step);
    return relief.elevation(start) > relief.elevation(centre) ? 0 : toLevel(fallHeight(relief, ruler, start));
  };
  const positions = [0, -trackError, trackError].map((shift) => aside(point, shift));
  const left = positions.map((centre) => sideLevel(centre, -1));
  const right = positions.map((centre) => sideLevel(centre, 1));
  return { left: Math.max(...left), right: Math.max(...right), mapped: Math.max(left[0], right[0]) };
}
