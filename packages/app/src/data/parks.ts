import { TILE_SIZE } from "@hikairn/engine";
import { pixels } from "@hikairn/pixels";
import { PARK_TILES_ZOOM } from "../zooms.ts";
import { openMap, type Paint } from "./paint.ts";
import { PARK_CLASS, PARK_LAYER } from "./sources.ts";

const PARKS = [{ layer: PARK_LAYER, wanted: (tags) => tags.class === PARK_CLASS, color: "#fff" }] satisfies Paint[];

/** Picture of the national parks of a tile, or `null` when it has none. */
export async function paintParks(x: number, y: number) {
  const [paint, { readRed }] = await Promise.all([openMap(PARK_TILES_ZOOM, x, y), pixels]);
  const picture = paint(PARKS, TILE_SIZE);
  return picture && readRed(picture);
}
