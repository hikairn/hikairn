import { DISTANT_ZOOM, FINE, heldBy, type Place, Relief, squareOf, WORLD_ZOOM } from "@hikairn/engine";
import type { ReliefUnder } from "@hikairn/engine/scene/source";
import { pixels } from "@hikairn/pixels";
import { once } from "./fetch.ts";
import { loadPicture } from "./picture.ts";
import { RELIEF_TILES, tileUrl } from "./sources.ts";

/** Heights of a tile, or `null` where the relief is not that fine. Whoever wants them, they are only read once. */
export const loadHeights = once(async (z: number, x: number, y: number) => {
  const colors = await loadPicture(tileUrl(RELIEF_TILES, z, x, y));
  return colors && (await pixels).readHeights(colors);
});
const loadTile = async (z: number, x: number, y: number) => (await loadHeights(z, x, y))?.heights ?? null;

/** Relief as fine as a zoom asks. */
export const reliefAt = (zoom: number) => new Relief(loadTile, zoom);
/** The relief that the scene has under a tile, and nothing more. */
export function reliefShown(tile: Place, { zoom, beside }: ReliefUnder) {
  const home = heldBy(tile, zoom);
  const there = new Set(squareOf(home.x - 1, home.y - 1, 3).filter((_, i) => beside[i]).map(String));
  return new Relief(async (z, x, y) => (z === zoom && there.has(String([x, y])) ? loadTile(z, x, y) : null), zoom, home);
}

/** Finest relief available, needed to judge exposure. */
export const relief = reliefAt(FINE);
/** Lighter relief, without exposure. */
export const roughRelief = reliefAt(WORLD_ZOOM);
/** Relief for the outline of walks of several days. */
export const distantRelief = reliefAt(DISTANT_ZOOM);
