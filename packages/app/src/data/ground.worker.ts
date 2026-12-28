import { expose, transfer } from "comlink";
import { loadCover } from "./cover.ts";
import { loadPicture } from "./picture.ts";
import { loadHeights } from "./relief.ts";

/** Reads what the light needs to know of the ground, away from the page so that the map stays smooth. */
const api = {
  async heights(z: number, x: number, y: number) {
    const heights = await loadHeights(z, x, y);
    return heights && transfer(heights, [heights.buffer]);
  },
  async cover(z: number, x: number, y: number, withTrees: boolean) {
    const cover = await loadCover(z, x, y, withTrees);
    return transfer(cover, [cover.buffer]);
  },
  async picture(url: string) {
    const picture = await loadPicture(url);
    return picture && transfer(picture, [picture.data.buffer]);
  },
};

export type GroundApi = typeof api;
expose(api);
