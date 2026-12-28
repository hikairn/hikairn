import { decodeTerrarium, Relief, WORLD_ZOOM } from "@rando/engine";
import { loadPicture } from "./picture.ts";
import { RELIEF_TILES, tileUrl } from "./sources.ts";

/** Heights in metres, row by row, or `null` where the relief is not that fine. */
export async function loadHeights(z: number, x: number, y: number, options?: RequestInit) {
  const picture = await loadPicture(tileUrl(RELIEF_TILES, z, x, y), options);
  return picture && decodeTerrarium(picture.data, 4);
}

/** Nothing that is worked out from the relief should keep the picture of the ground waiting. */
const loadLater = (z: number, x: number, y: number) => loadHeights(z, x, y, { priority: "low" });

/** Finest relief available, needed to judge exposure. */
export const relief = new Relief(loadLater);
/** Lighter relief, without exposure. */
export const roughRelief = new Relief(loadLater, [WORLD_ZOOM]);
/** Relief for the outline of walks of several days, about 110 m per pixel in the Alps. */
export const distantRelief = new Relief(loadLater, [WORLD_ZOOM - 3]);
