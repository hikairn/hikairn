import { decodeTerrarium, Relief, WORLD_ZOOM } from "@rando/engine";
import { RELIEF_TILES, tileUrl } from "./sources.ts";

/** Heights in metres, row by row, or `null` where the relief is not that fine. */
export async function loadHeights(z: number, x: number, y: number) {
  const response = await fetch(tileUrl(RELIEF_TILES, z, x, y));
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`Relief answered ${response.status}`);
  const image = await createImageBitmap(await response.blob(), { colorSpaceConversion: "none", premultiplyAlpha: "none" });
  const context = new OffscreenCanvas(image.width, image.height).getContext("2d", { willReadFrequently: true })!;
  context.drawImage(image, 0, 0);
  return decodeTerrarium(context.getImageData(0, 0, image.width, image.height).data, 4);
}

/** Finest relief available, needed to judge exposure. */
export const relief = new Relief(loadHeights);
/** Lighter relief, without exposure. */
export const roughRelief = new Relief(loadHeights, [WORLD_ZOOM]);
/** Relief for the outline of walks of several days, about 110 m per pixel in the Alps. */
export const distantRelief = new Relief(loadHeights, [WORLD_ZOOM - 3]);
