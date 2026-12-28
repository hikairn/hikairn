import { BUILDINGS_ZOOM, COVER_SIZE, type GroundSource } from "@rando/scene/source";
import { wrap } from "comlink";
import { once } from "./fetch.ts";
import type { GroundApi } from "./ground.worker.ts";
import { followPhotos, shownPhoto } from "./photos.ts";
import type { TreesApi } from "./trees.worker.ts";

/** Reading a tile takes much more time to a processor than to the network. One core stays free for the page, and one for the photos. */
const WORKERS = Math.min(4, Math.max(1, navigator.hardwareConcurrency - 2));
const workers = Array.from({ length: WORKERS }, () => wrap<GroundApi>(new Worker(new URL("./ground.worker.ts", import.meta.url), { type: "module" })));

/** The one that reads a place. It remembers its last tiles, so all that comes from the same one of the base map goes to it. */
function readerOf(z: number, x: number, y: number) {
  const up = Math.max(z - BUILDINGS_ZOOM, 0);
  return workers[(z - up + (x >> up) + 2 * (y >> up)) % WORKERS];
}

const trees = wrap<TreesApi>(new Worker(new URL("./trees.worker.ts", import.meta.url), { type: "module" }));
/** Heights of the trees of the last tiles, 64 kB each. */
const treesOf = once((z: number, x: number, y: number) => trees.heights(z, x, y, COVER_SIZE), 256);

/** All that the scene asks about the world, read in the background. */
export const groundSource: GroundSource = {
  heights: (z, x, y) => readerOf(z, x, y).heights(z, x, y),
  async cover(z, x, y, withTrees) {
    // Asked for at once, as they take the longest to come.
    const heights = treesOf(z, x, y);
    return readerOf(z, x, y).cover(z, x, y, withTrees ? await heights : undefined);
  },
  buildings: (x, y) => readerOf(BUILDINGS_ZOOM, x, y).buildings(x, y),
  photo: shownPhoto,
  followPhotos,
};
