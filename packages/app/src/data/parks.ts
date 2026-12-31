import { TILE_SIZE } from "@hikairn/engine";
import { PARK_TILES_ZOOM } from "../zooms.ts";
import { openMap } from "./paint.ts";
import { PARK_CLASS, PARK_LAYER } from "./sources.ts";

/** Picture of the national parks of a tile, or `null` when it has none. */
export async function paintParks(x: number, y: number) {
  const paint = await openMap(PARK_TILES_ZOOM, x, y);
  return paint(PARK_LAYER, (tags) => tags.class === PARK_CLASS, TILE_SIZE);
}
