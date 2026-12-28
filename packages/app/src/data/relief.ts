import { Relief, WORLD_ZOOM } from "@rando/engine";
import { loadHeights } from "./heights.ts";

/** Finest relief available, needed to judge exposure. */
export const relief = new Relief(loadHeights);
/** Lighter relief, without exposure. */
export const roughRelief = new Relief(loadHeights, [WORLD_ZOOM]);
/** Relief for the outline of walks of several days, about 110 m per pixel in the Alps. */
export const distantRelief = new Relief(loadHeights, [WORLD_ZOOM - 3]);
