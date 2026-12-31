import { readHeights } from "@hikairn/wasm";
import { expose, transfer } from "comlink";
import { load } from "libwebp-simd";
import url from "libwebp-simd/decoder.wasm?url";
import { find } from "./fetch.ts";
import { RELIEF_TILES, tileUrl } from "./sources.ts";

const decoder = load(url);

/** Reads the relief beside its caller, which can go on meanwhile. */
const api = {
  /** Heights of a tile with the lowest and the highest, or `null` where the relief is not that fine. */
  async read(z: number, x: number, y: number) {
    const [decode, response] = await Promise.all([decoder, find(tileUrl(RELIEF_TILES, z, x, y))]);
    if (!response) return null;
    const tile = readHeights(decode(new Uint8Array(await response.arrayBuffer())).data);
    return transfer(tile, [tile.heights.buffer]);
  },
};

export type ReliefApi = typeof api;
expose(api);
