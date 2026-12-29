import { clamp, heldBy } from "@hikairn/engine";
import type { GroundSource } from "@hikairn/engine/scene/source";
import { wrap } from "comlink";
import type { GroundApi } from "./ground.worker.ts";
import { MAP_TILES_ZOOM } from "./sources.ts";

/** Reading a tile takes much more time to a processor than to the network. One core stays free for the page, and more workers than this gain nothing. */
const MOST = 4;
const WORKERS = clamp(navigator.hardwareConcurrency - 1, 1, MOST);
const workers = Array.from({ length: WORKERS }, () => wrap<GroundApi>(new Worker(new URL("./ground.worker.ts", import.meta.url), { type: "module" })));

/** The one that reads a place. It remembers its last tiles, so all that comes from the same one of the base map goes to it. */
function readerOf(z: number, x: number, y: number) {
  const held = heldBy({ zoom: z, x, y }, MAP_TILES_ZOOM);
  return workers[(held.zoom + held.x + 2 * held.y) % WORKERS];
}

/** All that the scene asks about the world, read in the background. */
export const groundSource: GroundSource = {
  ground: (z, x, y) => readerOf(z, x, y).ground(z, x, y),
  buildingsZoom: MAP_TILES_ZOOM,
  buildings: (x, y) => readerOf(MAP_TILES_ZOOM, x, y).buildings(x, y),
};
