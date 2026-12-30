import { FIRST_ZOOM } from "../zooms.ts";

/** Distances, the center of the view being at 1: up to where the ground is looked at, as a tilted view goes on up to the horizon. */
export const LOOKED_AT = 2.5;
/** Where what is shown starts to fade. It is gone where nothing is looked at any more. */
const FADE = 1.5;
/** Zooms over which it comes in, before the one that has it. */
const COMING = 0.5;

/**
 * Where trails, hikes and the reception start to fade, then are gone. The relief gets coarser with the distance, by a zoom each time that
 * it doubles. They go no further than where it is as fine as that of their first zoom, so that they come in with it, from the closest ones on.
 * Straight ahead, the center is the closest ground, so nothing shows before it is reached.
 */
export function shownUpTo(zoom: number): [fade: number, gone: number] | null {
  const fine = 2 ** (zoom - FIRST_ZOOM);
  const gone = Math.min(LOOKED_AT, fine * 2 ** COMING);
  return gone > 1 ? [Math.min(FADE, fine), gone] : null;
}
