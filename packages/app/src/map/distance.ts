import { RECEPTION_ZOOM, TRAIL_ZOOM } from "./zooms.ts";

/** Distances, the centre of the view being at 1: up to where the ground is looked at, as a tilted view goes on up to the horizon. */
export const LOOKED_AT = 2.5;
/** Where trails start to fade. They are gone where nothing is looked at any more. */
const FADE = 1.5;
/** Zooms over which they come in, before the one that has them. */
const COMING = 0.5;
/** The corners of a screen that shows the ground from above. */
const CORNERS = 1.3;
/** Furthest that the phone reception is worked out. */
const RECEPTION = 9;

/**
 * Where trails and hikes start to fade, then are gone. The relief gets coarser with the distance, by a zoom each time that it doubles. They
 * go no further than where it is as fine as that of the first zoom that has them, so that they come in with it, from the closest ones on.
 */
export const trailsUpTo = (zoom: number): [fade: number, gone: number] =>
  [Math.min(FADE, 2 ** (zoom - TRAIL_ZOOM)), Math.min(LOOKED_AT, 2 ** (zoom - TRAIL_ZOOM + COMING))];

/** How far the phone reception shows: as many kilometres at any zoom, those that the whole screen shows from above at the first zoom that has it. */
export const workedOutUpTo = (zoom: number) => (zoom < RECEPTION_ZOOM ? 0 : Math.min(CORNERS * 2 ** (zoom - RECEPTION_ZOOM), RECEPTION));
