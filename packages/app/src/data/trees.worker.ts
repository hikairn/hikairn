import { expose, transfer } from "comlink";
import { loadTrees } from "./trees.ts";

/** Reads the heights of trees in a single place, as close tiles share the same files, and their server only answers a few requests at once. */
const api = {
  async heights(z: number, x: number, y: number, size: number) {
    const heights = await loadTrees(z, x, y, size);
    return heights && transfer(heights, [heights.buffer]);
  },
};

export type TreesApi = typeof api;
expose(api);
