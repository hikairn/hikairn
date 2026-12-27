import { decodeTerrarium, Relief, WORLD_ZOOM } from "@rando/engine";
import { RELIEF_TILES } from "./sources.ts";

async function loadTile(z: number, x: number, y: number) {
  const response = await fetch(RELIEF_TILES.replace("{z}", String(z)).replace("{x}", String(x)).replace("{y}", String(y)));
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`Relief answered ${response.status}`);
  const image = await createImageBitmap(await response.blob(), { colorSpaceConversion: "none", premultiplyAlpha: "none" });
  const context = new OffscreenCanvas(image.width, image.height).getContext("2d", { willReadFrequently: true })!;
  context.drawImage(image, 0, 0);
  return decodeTerrarium(context.getImageData(0, 0, image.width, image.height).data, 4);
}

/** Finest relief available, needed to judge exposure. */
export const relief = new Relief(loadTile);
/** Lighter relief, without exposure. */
export const roughRelief = new Relief(loadTile, [WORLD_ZOOM]);
/** Relief for the outline of walks of several days, about 110 m per pixel in the Alps. */
export const distantRelief = new Relief(loadTile, [WORLD_ZOOM - 3]);
