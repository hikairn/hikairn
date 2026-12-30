import type { SnowSource } from "@hikairn/engine/scene";
import { BANDS, dayNumber, FINEST, SAMPLES } from "@hikairn/snow";
import { SNOW_INKS, STEEP_COLOR, unknownColor } from "../colors.ts";
import { snowTile } from "../data/workshop.ts";

/** Days that can be looked at, today being the first. */
export const SNOW_DAYS = 7;
/** A date some days after another one. */
export function dateAfter(date: string, days: number) {
  const after = new Date(date);
  after.setUTCDate(after.getUTCDate() + days);
  return after.toISOString().slice(0, 10);
}

/** How white the ground gets from each depth on, and the share of it under stripes. Less than the first depth shows nothing. */
export const WHITES = [0.45, 0.75, 0.95];
export const INKED = [0.13, 0.19, 0.27];
/** How much of its color covers a steep slope, as the relief must still be read under it. */
export const STEEP_SHARE = 0.36;

/** The snow of a date, laid on the ground, with its steep slopes or not. */
export const snowOf = (date: string, steep: boolean): SnowSource => ({
  finest: FINEST,
  samples: SAMPLES,
  bands: BANDS.map((depth, i) => ({ depth, white: WHITES[i], ink: SNOW_INKS[i], inked: INKED[i] })),
  steep: steep ? { color: STEEP_COLOR, share: STEEP_SHARE } : null,
  unknown: unknownColor,
  tile: (zoom, x, y) => snowTile(dayNumber(date), zoom, x, y),
});
