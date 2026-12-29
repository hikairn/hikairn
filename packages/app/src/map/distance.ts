import { RATING_ZOOM } from "../store.ts";

/** How far trails are gone, the centre of the view being at 1. */
export const GONE = 9;
/** The same for the corners of a screen that shows the ground from above. */
const CORNERS = 1.3;

/**
 * How far what is worked out for the map shows, the centre of the view being at 1: the ratings of the trails and the phone reception. It is as
 * many kilometres at any zoom, those that the whole screen shows from above at the first zoom that has them, and never further than the trails.
 */
export const workedOutUpTo = (zoom: number) => (zoom < RATING_ZOOM ? 0 : Math.min(CORNERS * 2 ** (zoom - RATING_ZOOM), GONE));
