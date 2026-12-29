import { expose, transfer } from "comlink";
import { find, once } from "./fetch.ts";
import { changeTones, toneOf } from "./photoTones.ts";
import { PHOTO_TILES, tileUrl } from "./sources.ts";

/** Tones read across a picture, in each direction. */
const CELLS = 8;

async function load(z: number, x: number, y: number) {
  const response = await find(tileUrl(PHOTO_TILES, z, x, y));
  return response && createImageBitmap(await response.blob());
}

function read(picture: ImageBitmap, size: number) {
  const context = new OffscreenCanvas(size, size).getContext("2d", { alpha: false, willReadFrequently: true })!;
  context.imageSmoothingQuality = "high";
  context.drawImage(picture, 0, 0, size, size);
  return context.getImageData(0, 0, size, size);
}

/** Mean colours of a picture, twice as fine as its tones, for the four pictures that come after it. */
const meansOf = once(async (z: number, x: number, y: number) => {
  const picture = await load(z, x, y);
  return picture && read(picture, CELLS * 2).data;
});

/** How much lighter the picture before shows the same ground, for each cell and colour of a picture. */
const changeOf = once(async (z: number, x: number, y: number) => {
  const [own, before] = await Promise.all([meansOf(z, x, y), meansOf(z - 1, x >> 1, y >> 1)]);
  if (!own || !before) return null;
  const at = (means: Uint8ClampedArray, column: number, row: number, colour: number) => means[(row * CELLS * 2 + column) * 4 + colour];
  return Float32Array.from({ length: CELLS * CELLS * 3 }, (_, i) => {
    const [column, row, colour] = [Math.floor(i / 3) % CELLS, Math.floor(i / 3 / CELLS), i % 3];
    const mean = [0, 1, 2, 3].reduce((sum, part) => sum + at(own, column * 2 + (part % 2), row * 2 + (part >> 1), colour), 0) / 4;
    return toneOf(at(before, (x & 1) * CELLS + column, (y & 1) * CELLS + row, colour)) - toneOf(mean);
  });
});

/**
 * Sum of the changes from the picture of the whole Earth down to a zoom, at the middle of each cell of a picture. The pictures beside it count
 * too, so that no edge shows, but not at its own zoom: there, they would be many more to load.
 */
async function changesDownTo(zoom: number, column: number, row: number) {
  const sums = new Float32Array(CELLS * CELLS * 3);
  await Promise.all(Array.from({ length: zoom }, async (_, i) => {
    const z = i + 1;
    const world = 2 ** z;
    const axes = [column, row].map((place) => Array.from({ length: CELLS }, (_, j) => {
      // Changes belong to the middle of their cell, and are even in between.
      const at = (place * CELLS + j + 0.5) * (world / 2 ** zoom) - 0.5;
      const first = Math.floor(at);
      return z === zoom ? { cells: [first, first], part: 0 } : { cells: [first, first + 1], part: at - first };
    }));
    const [across, down] = axes.map((places) => [...new Set(places.flatMap(({ cells }) => cells.map((cell) => Math.floor(cell / CELLS))))]);
    const changes = new Map<string, Float32Array | null>();
    await Promise.all(down.filter((y) => y >= 0 && y < world).flatMap((y) => across.map(async (x) => changes.set(`${x}/${y}`, await changeOf(z, x & (world - 1), y)))));
    const at = (x: number, y: number, colour: number) => changes.get(`${Math.floor(x / CELLS)}/${Math.floor(y / CELLS)}`)?.[((y & (CELLS - 1)) * CELLS + (x & (CELLS - 1))) * 3 + colour] ?? 0;
    for (let j = 0; j < sums.length; j++) {
      const { cells: [left, right], part } = axes[0][Math.floor(j / 3) % CELLS];
      const { cells: [top, bottom], part: low } = axes[1][Math.floor(j / 3 / CELLS)];
      const [high, under] = [top, bottom].map((y) => at(left, y, j % 3) * (1 - part) + at(right, y, j % 3) * part);
      sums[j] += high * (1 - low) + under * low;
    }
  }));
  return sums;
}

const api = {
  /**
   * The picture of a tile as the map shows it, or `null` where there is none this fine. Pictures of the same ground come from other seasons
   * from a zoom to the next, or from a place to the one beside. So each zoom only adds the details that the one before could not show: its
   * broad tones stay those of the zoom before, up to the picture of the whole Earth.
   */
  async photo(z: number, x: number, y: number) {
    const [picture, changes] = await Promise.all([load(z, x, y), changesDownTo(z, x, y)]);
    if (!picture) return null;
    const pixels = read(picture, picture.width);
    changeTones(pixels.data, changes.map(Math.exp));
    const photo = await createImageBitmap(pixels);
    return transfer(photo, [photo]);
  },
};

export type PhotoApi = typeof api;
expose(api);
