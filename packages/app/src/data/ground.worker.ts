import { expose, transfer } from "comlink";
import { loadCover, loadGround } from "./cover.ts";

/** Reads what the light needs to know of the ground, away from the page so that the map stays smooth. */
const api = {
  async heights(z: number, x: number, y: number) {
    const heights = await loadGround(z, x, y);
    return heights && transfer(heights, [heights.buffer]);
  },
  async cover(z: number, x: number, y: number, withTrees: boolean) {
    const cover = await loadCover(z, x, y, withTrees);
    return transfer(cover, [cover.buffer]);
  },
};

export type GroundApi = typeof api;
expose(api);
