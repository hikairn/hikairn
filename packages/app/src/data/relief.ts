import { FINE, Relief, WORLD_ZOOM } from "@hikairn/engine";
import { pixels } from "@hikairn/pixels";
import { once } from "./fetch.ts";
import { loadPicture } from "./picture.ts";
import { RELIEF_TILES, tileUrl } from "./sources.ts";

/** Heights written as colours, or `null` where the relief is not that fine. */
export const loadColours = (z: number, x: number, y: number, options?: RequestInit) => loadPicture(tileUrl(RELIEF_TILES, z, x, y), options);

/** Tiles remembered by each worker, 1 MB each: enough for the trails of a few places at once. */
const KEPT = 48;
/** Nothing that is worked out from the relief should keep the picture of the ground waiting. */
const loadLater = once(async (z: number, x: number, y: number) => {
  const colours = await loadColours(z, x, y, { priority: "low" });
  return colours && (await pixels).readHeights(colours.data).heights;
}, KEPT);

/** Zoom for walks of several days, about 110 m per pixel in the Alps. */
const DISTANT_ZOOM = 9;

/** Relief as fine as a zoom asks. */
export const reliefAt = (zoom: number) => new Relief(loadLater, zoom);
/** Finest relief available, needed to judge exposure. */
export const relief = reliefAt(FINE);
/** Lighter relief, without exposure. */
export const roughRelief = reliefAt(WORLD_ZOOM);
/** Relief for the outline of walks of several days. */
export const distantRelief = reliefAt(DISTANT_ZOOM);
