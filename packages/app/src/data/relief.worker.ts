import { readHeights } from "@hikairn/wasm";
import { expose, transfer } from "comlink";
import { find } from "./fetch.ts";
import { RELIEF_TILES, tileUrl } from "./sources.ts";
import { pixelsOf } from "./webp.ts";

/** Reads the relief beside its caller, which can go on meanwhile. */
const api = {
  /** Heights of a tile with the lowest and the highest, or `null` where the relief is not that fine. */
  async read(z: number, x: number, y: number) {
    const response = await find(tileUrl(RELIEF_TILES, z, x, y));
    if (!response) return null;
    const tile = readHeights(await pixelsOf(response));
    return transfer(tile, [tile.heights.buffer]);
  },
};

export type ReliefApi = typeof api;
expose(api);
