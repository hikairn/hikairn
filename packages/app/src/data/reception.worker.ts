import { ANTENNAS, PAD, Painter, REACH, SIZE, ZOOM } from "@rando/coverage";
import { fromTile, worldMetres } from "@rando/engine";
import { expose, transfer } from "comlink";
import { find, once } from "./fetch.ts";
import { RELIEF_TILES, tileUrl } from "./sources.ts";

/** Tiles of relief that neighbouring pictures share. */
const KEPT = 48;

/** Pictures and files of antennas across the world. */
const PICTURES = 2 ** ZOOM;
const FILES = PICTURES / 2;
const wrapped = (x: number, across: number) => ((x % across) + across) % across;

/** A tile of relief, or `null` at sea. Its colours are heights, so nothing may change them. */
const loadRelief = once(async (x: number, y: number) => {
  const response = y >= 0 && y < PICTURES ? await find(tileUrl(RELIEF_TILES, ZOOM, x, y)) : null;
  return response && createImageBitmap(await response.blob(), { premultiplyAlpha: "none", colorSpaceConversion: "none" });
}, KEPT);

const loadAntennas = once(async (x: number, y: number) => {
  const response = await find(location.origin + tileUrl(ANTENNAS, ZOOM - 1, x, y));
  return new Uint16Array(response ? await response.arrayBuffer() : []);
}, KEPT);

/** Antennas that reach a picture, by their column and row from its corner. Those of every file take turns, so that they stay mixed. */
async function antennasAround(x: number, y: number, reach: number) {
  const [left, right] = [x - reach / SIZE, x + 1 + reach / SIZE].map((value) => Math.floor(value / 2));
  const [top, bottom] = [y - reach / SIZE, y + 1 + reach / SIZE].map((value) => Math.floor(value / 2));
  const files: Promise<{ west: number; north: number; places: Uint16Array }>[] = [];
  for (let column = left; column <= right; column++) {
    for (let row = Math.max(top, 0); row <= Math.min(bottom, FILES - 1); row++) {
      files.push(loadAntennas(wrapped(column, FILES), row).then((places) => ({ west: (2 * column - x) * SIZE, north: (2 * row - y) * SIZE, places })));
    }
  }
  const loaded = await Promise.all(files);
  const found: number[] = [];
  const near = (value: number) => value >= -reach && value < SIZE + reach;
  for (let i = 0; i < Math.max(...loaded.map(({ places }) => places.length)); i += 2) {
    for (const { west, north, places } of loaded) {
      const [column, row] = [west + places[i], north + places[i + 1]];
      if (near(column) && near(row)) found.push(column, row);
    }
  }
  return new Int16Array(found);
}

let painter: Painter | undefined;
/** The painter has a single canvas, so pictures wait for each other. */
let last: Promise<unknown> = Promise.resolve();

const api = {
  /** Picture of where phones find a network, or `null` when no antenna is near. */
  async paint(x: number, y: number) {
    const metres = worldMetres(fromTile([x, y + 0.5], ZOOM)[1]) / PICTURES / SIZE;
    const reach = REACH / metres + PAD;
    const antennas = await antennasAround(x, y, reach);
    if (!antennas.length) return null;
    const around = Math.ceil(reach / SIZE);
    const across = 2 * around + 1;
    const relief = await Promise.all(Array.from({ length: across * across }, (_, i) => loadRelief(wrapped(x - around + (i % across), PICTURES), y - around + Math.floor(i / across))));
    const painted = last.then(() => {
      if (!painter || painter.gl.isContextLost()) painter = new Painter();
      return painter.paint({ metres, around, relief }, antennas);
    });
    last = painted.catch(() => {});
    const picture = await painted;
    return transfer(picture, [picture]);
  },
};

export type ReceptionApi = typeof api;
expose(api);
