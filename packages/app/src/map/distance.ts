import { RATING_ZOOM } from "../store.ts";

/** Distances, the centre of the view being at 1: up to where the ground is looked at, as a tilted view goes on up to the horizon. */
export const LOOKED_AT = 2.5;
/** Where trails, then their edges, start to fade and are gone. */
export const [FADE, GONE] = [5, 9];
export const [EDGES_FADE, EDGES_GONE] = [1.5, 4];
/** The corners of a screen that shows the ground from above. */
const CORNERS = 1.3;

/**
 * How far what is worked out for the map shows: the ratings of the trails and the phone reception. It is as many kilometres at any zoom,
 * those that the whole screen shows from above at the first zoom that has them, and never further than the trails.
 */
export const workedOutUpTo = (zoom: number) => (zoom < RATING_ZOOM ? 0 : Math.min(CORNERS * 2 ** (zoom - RATING_ZOOM), GONE));
