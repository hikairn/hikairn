import { expose, transfer } from "comlink";
import { once } from "./fetch.ts";
import { DETAIL_PHOTO_TILES, WORLD_PHOTO_TILES } from "./sources.ts";

const TILE = 512;
/** Finest zoom at which the world photo is a single picture. Mapterhorn blends countries into it from the next one. */
const COLOUR_ZOOM = 8;
/** Zoom from which each zoom of the detail is a finer version of the same picture. */
const DETAIL_ZOOM = 11;
/** Tones over a tile of that zoom, in each direction. They are about 2 km apart: closer ones would follow fields and snow, which change between two photos. */
const CELLS = 8;
/** Keeps the tone of nearly black pixels steady. */
const DARK = 4;

const load = async (tiles: string, z: number, x: number, y: number) => {
  const response = await fetch(tiles.replace("{z}", String(z)).replace("{x}", String(x)).replace("{y}", String(y)));
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`Photos answered ${response.status}`);
  return createImageBitmap(await response.blob());
};

/** Pixels of a square of the image, resized. Each one is the mean of what it covers. */
function readPixels(image: ImageBitmap, size: number, left = 0, top = 0, side = TILE) {
  const context = new OffscreenCanvas(size, size).getContext("2d", { willReadFrequently: true })!;
  context.imageSmoothingQuality = "high";
  context.drawImage(image, left, top, side, side, 0, 0, size, size);
  return context.getImageData(0, 0, size, size);
}

/** How much brighter the world is than a photo, for each cell and colour of a tile. */
const compare = once(async (tiles: string, x: number, y: number) => {
  const span = 2 ** (DETAIL_ZOOM - COLOUR_ZOOM);
  const side = TILE / span;
  const [world, photo] = await Promise.all([
    load(WORLD_PHOTO_TILES, COLOUR_ZOOM, Math.floor(x / span), Math.floor(y / span)), load(tiles, DETAIL_ZOOM, x, y),
  ]);
  if (!world || !photo) return null;
  const colours = readPixels(world, CELLS, (x % span) * side, (y % span) * side, side).data;
  const own = readPixels(photo, CELLS).data;
  return Float32Array.from(colours, (value, i) => (value + DARK) / (own[i] + DARK));
});

/** Tones of a tile and of the cells around it, so that they change evenly from a tile to the next. */
const GRID = CELLS + 2;
const tonesOf = once(async (tiles: string, x: number, y: number) => {
  const around = await Promise.all(Array.from({ length: 9 }, (_, i) => compare(tiles, x - 1 + (i % 3), y - 1 + Math.floor(i / 3))));
  const grid = new Float32Array(GRID * GRID * 4).fill(1);
  const inside = (cell: number) => Math.min(CELLS - 1, Math.max(0, cell));
  for (let i = 0; i < GRID * GRID; i++) {
    const [column, row] = [(i % GRID) - 1, Math.floor(i / GRID) - 1];
    const beside = around[(Math.floor(row / CELLS) + 1) * 3 + Math.floor(column / CELLS) + 1];
    const [cells, at] = beside ? [beside, ((row + CELLS) % CELLS) * CELLS + ((column + CELLS) % CELLS)] : [around[4], inside(row) * CELLS + inside(column)];
    if (cells) grid.set(cells.subarray(at * 4, at * 4 + 4), i * 4);
  }
  return grid;
});
/**
 * Photo of the ground, or nothing where a coarser one is the finest there is. The colours come from one picture of the whole world.
 * Finer photos are brought to the mean colours of each area, so a country or a zoom does not change them.
 */
async function photo(z: number, x: number, y: number) {
  if (z < DETAIL_ZOOM) return load(WORLD_PHOTO_TILES, z, x, y);
  const aerial = await load(DETAIL_PHOTO_TILES, z, x, y);
  const detail = aerial ?? (await load(WORLD_PHOTO_TILES, z, x, y));
  if (!detail) return null;
  const span = 2 ** (z - DETAIL_ZOOM);
  const tones = await tonesOf(aerial ? DETAIL_PHOTO_TILES : WORLD_PHOTO_TILES, Math.floor(x / span), Math.floor(y / span));
  const image = readPixels(detail, TILE);
  const { data } = image;
  // Tones belong to the middle of their cell, and change evenly in between.
  const place = (tile: number, pixel: number) => (((tile % span) + (pixel + 0.5) / TILE) / span) * CELLS + 0.5;
  const columns = Float32Array.from({ length: TILE }, (_, i) => place(x, i));
  for (let row = 0, i = 0; row < TILE; row++) {
    const down = place(y, row);
    const top = Math.floor(down) * GRID;
    const bottom = top + GRID;
    const lower = down % 1;
    for (let column = 0; column < TILE; column++, i += 4) {
      const left = Math.floor(columns[column]);
      const right = left + 1;
      const further = columns[column] - left;
      for (let colour = 0; colour < 3; colour++) {
        const upper = tones[(top + left) * 4 + colour] * (1 - further) + tones[(top + right) * 4 + colour] * further;
        const under = tones[(bottom + left) * 4 + colour] * (1 - further) + tones[(bottom + right) * 4 + colour] * further;
        data[i + colour] *= upper * (1 - lower) + under * lower;
      }
    }
  }
  return createImageBitmap(image);
}

const api = {
  async photo(z: number, x: number, y: number) {
    const image = await photo(z, x, y);
    return image && transfer(image, [image]);
  },
};

export type PhotoApi = typeof api;
expose(api);
