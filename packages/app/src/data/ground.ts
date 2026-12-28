import { expose, transfer } from "comlink";
import { loadHeights } from "./relief.ts";

/** Heights for the light, read away from the page so that the map stays smooth. */
const api = {
  async heights(z: number, x: number, y: number) {
    const heights = await loadHeights(z, x, y);
    return heights && transfer(heights, [heights.buffer]);
  },
};

export type GroundApi = typeof api;
expose(api);
