import type { SnowSource } from "@hikairn/engine/scene";
import { dayNumber, FINEST, SAMPLES, SOME } from "@hikairn/snow";
import { SLOPE_INKS, SNOW_INKS, unknownColor } from "../colors.ts";
import { snowTile } from "../data/workshop.ts";

/** Days that can be looked at, today being the first. */
export const SNOW_DAYS = 7;
/** A date some days after another one. */
export function dateAfter(date: string, days: number) {
  const after = new Date(date);
  after.setUTCDate(after.getUTCDate() + days);
  return after.toISOString().slice(0, 10);
}

/** Depths between which the snow looks different, in meters: from 5 cm to 4 m, as on the maps of the Swiss service. */
export const DEPTHS = [SOME, 4] as const;
/** Slopes between which their color changes, in degrees. Most avalanches start from the first one on. */
export const SLOPES = [30, 45] as const;
/** The snow of a date, laid on the ground, with its steep slopes or not. */
export const snowOf = (date: string, steep: boolean): SnowSource => ({
  finest: FINEST,
  samples: SAMPLES,
  depths: DEPTHS,
  hides: [0.5, 0.75],
  inks: SNOW_INKS,
  steep: steep ? { slopes: SLOPES, inks: SLOPE_INKS } : null,
  unknown: unknownColor,
  tile: (zoom, x, y) => snowTile(dayNumber(date), zoom, x, y),
});
