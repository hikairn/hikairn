import { decodeTerrarium, Relief, WORLD_ZOOM } from "@rando/engine";
import { loadPicture } from "./picture.ts";
import { RELIEF_TILES, tileUrl } from "./sources.ts";

/** Heights in metres, row by row, or `null` where the relief is not that fine. */
export async function loadHeights(z: number, x: number, y: number) {
  const picture = await loadPicture(tileUrl(RELIEF_TILES, z, x, y));
  return picture && decodeTerrarium(picture.data, 4);
}

/** Finest relief available, needed to judge exposure. */
export const relief = new Relief(loadHeights);
/** Lighter relief, without exposure. */
export const roughRelief = new Relief(loadHeights, [WORLD_ZOOM]);
/** Relief for the outline of walks of several days, about 110 m per pixel in the Alps. */
export const distantRelief = new Relief(loadHeights, [WORLD_ZOOM - 3]);
