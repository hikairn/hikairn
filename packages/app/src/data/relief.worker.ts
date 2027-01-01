import { measuredRow, TILE_SIZE, tileOf } from "@hikairn/engine";
import { readHeights } from "@hikairn/wasm";
import { expose, transfer } from "comlink";
import { find } from "./fetch.ts";
import { RELIEF_TILES, tileUrl } from "./sources.ts";
import { pixelsOf } from "./webp.ts";

/** Reads the relief beside its caller, which can go on meanwhile. */
const api = {
  /** Heights of a tile with the lowest and the highest, or `null` where the relief is not that fine. */
  async read(z: number, x: number, y: number) {
    const rowOf = (row: number) => measuredRow(z, y * TILE_SIZE + row);
    const measured = tileOf(rowOf(TILE_SIZE / 2));
    const response = await find(tileUrl(RELIEF_TILES, z, x, measured));
    if (!response) return null;
    const tile = readHeights(await pixelsOf(response));
    for (let row = 0; row < TILE_SIZE; row++) {
      const from = rowOf(row) - measured * TILE_SIZE;
      if (from !== row)
        tile.heights.copyWithin(row * TILE_SIZE, from * TILE_SIZE, (from + 1) * TILE_SIZE);
    }
    return transfer(tile, [tile.heights.buffer]);
  },
};

export type ReliefApi = typeof api;
expose(api);
