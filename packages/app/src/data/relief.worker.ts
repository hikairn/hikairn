import { TILE_SIZE } from "@hikairn/engine";
import { openHeights } from "@hikairn/wasm/webp";
import { expose, transfer } from "comlink";
import { find } from "./fetch.ts";
import { RELIEF_TILES, tileUrl } from "./sources.ts";

const decoder = openHeights(TILE_SIZE ** 2);

/** Reads the relief beside its caller, which can go on meanwhile. */
const api = {
  /** Heights of a tile with the lowest and the highest, or `null` where the relief is not that fine. */
  async read(z: number, x: number, y: number) {
    const [read, response] = await Promise.all([decoder, find(tileUrl(RELIEF_TILES, z, x, y))]);
    if (!response) return null;
    const tile = read(await response.arrayBuffer());
    return transfer(tile, [tile.heights.buffer]);
  },
};

export type ReliefApi = typeof api;
expose(api);
