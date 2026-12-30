import { FINE, Relief, WORLD_ZOOM } from "@hikairn/engine";
import { pixels } from "@hikairn/pixels";
import { once } from "./fetch.ts";
import { loadPicture } from "./picture.ts";
import { RELIEF_TILES, tileUrl } from "./sources.ts";

/** Tiles remembered by each worker, 1 MB each: enough for the trails of a few places at once. */
const KEPT = 24;
/** Heights of a tile, or `null` where the relief is not that fine. Whoever wants them, they are only read once. */
export const loadHeights = once(async (z: number, x: number, y: number) => {
  const colours = await loadPicture(tileUrl(RELIEF_TILES, z, x, y));
  return colours && (await pixels).readHeights(colours.data);
}, KEPT);
const loadTile = async (z: number, x: number, y: number) => (await loadHeights(z, x, y))?.heights ?? null;

/** Zoom for walks of several days, about 110 m per pixel in the Alps. */
const DISTANT_ZOOM = 9;

/** Relief as fine as a zoom asks. */
export const reliefAt = (zoom: number) => new Relief(loadTile, zoom);
/** Finest relief available, needed to judge exposure. */
export const relief = reliefAt(FINE);
/** Lighter relief, without exposure. */
export const roughRelief = reliefAt(WORLD_ZOOM);
/** Relief for the outline of walks of several days. */
export const distantRelief = reliefAt(DISTANT_ZOOM);
