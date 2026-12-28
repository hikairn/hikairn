import { BUILDINGS_ZOOM, type GroundSource } from "@rando/scene/source";
import { wrap } from "comlink";
import type { GroundApi } from "./ground.worker.ts";

/** Reading a tile takes much more time to a processor than to the network. One core stays free for the page. */
const WORKERS = Math.min(4, Math.max(1, navigator.hardwareConcurrency - 1));
const workers = Array.from({ length: WORKERS }, () => wrap<GroundApi>(new Worker(new URL("./ground.worker.ts", import.meta.url), { type: "module" })));

/** The one that reads a place. It remembers its last tiles, so all that comes from the same one of the base map goes to it. */
function readerOf(z: number, x: number, y: number) {
  const up = Math.max(z - BUILDINGS_ZOOM, 0);
  return workers[(z - up + (x >> up) + 2 * (y >> up)) % WORKERS];
}

/** All that the scene asks about the world, read in the background. */
export const groundSource: GroundSource = {
  ground: (z, x, y) => readerOf(z, x, y).ground(z, x, y),
  async biomes() {
    const response = await fetch(new URL("./biomes.webp", import.meta.url));
    return createImageBitmap(await response.blob(), { colorSpaceConversion: "none", premultiplyAlpha: "none" });
  },
  buildings: (x, y) => readerOf(BUILDINGS_ZOOM, x, y).buildings(x, y),
};
