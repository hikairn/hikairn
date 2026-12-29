import { decodeTerrarium, FINE, Relief, WORLD_ZOOM } from "@rando/engine";
import { once } from "./fetch.ts";
import { loadPicture } from "./picture.ts";
import { RELIEF_TILES, tileUrl } from "./sources.ts";

/** Heights in metres, row by row, or `null` where the relief is not that fine. */
export async function loadHeights(z: number, x: number, y: number, options?: RequestInit) {
  const picture = await loadPicture(tileUrl(RELIEF_TILES, z, x, y), options);
  return picture && decodeTerrarium(picture.data, 4);
}

/** Tiles remembered, 1 MB each: enough for the trails of a few places at once. */
const KEPT = 96;
/** Nothing that is worked out from the relief should keep the picture of the ground waiting. */
const loadLater = once((z: number, x: number, y: number) => loadHeights(z, x, y, { priority: "low" }), KEPT);

/** Relief as fine as a zoom asks. */
export const reliefAt = (zoom: number) => new Relief(loadLater, zoom);
/** Finest relief available, needed to judge exposure. */
export const relief = reliefAt(FINE);
/** Lighter relief, without exposure. */
export const roughRelief = reliefAt(WORLD_ZOOM);
/** Relief for the outline of walks of several days, about 110 m per pixel in the Alps. */
export const distantRelief = reliefAt(WORLD_ZOOM - 3);
