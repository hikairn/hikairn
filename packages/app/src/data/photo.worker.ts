import { mixFour, squareOf } from "@hikairn/engine";
import { changeTones, toneOf } from "@hikairn/wasm";
import { expose, transfer } from "comlink";
import { findBitmap } from "./fetch.ts";
import { once } from "./memory.ts";
import { PHOTO_TILES, tileUrl } from "./sources.ts";

/** Tones read across a picture, in each direction. */
const CELLS = 8;

const load = (z: number, x: number, y: number) => findBitmap(tileUrl(PHOTO_TILES, z, x, y));

function read(picture: ImageBitmap, size: number) {
  const context = new OffscreenCanvas(size, size).getContext("2d", {
    alpha: false,
    willReadFrequently: true,
  })!;
  context.imageSmoothingQuality = "high";
  context.drawImage(picture, 0, 0, size, size);
  return context.getImageData(0, 0, size, size);
}

/** Mean colors of a picture, twice as fine as its tones, for the four pictures that come after it. */
const meansOf = once(async (z: number, x: number, y: number) => {
  const picture = await load(z, x, y);
  return picture && read(picture, CELLS * 2).data;
});

/** How much lighter the picture before shows the same ground, for each cell and color of a picture. */
async function changeFrom(own: Uint8ClampedArray | null, z: number, x: number, y: number) {
  const before = z ? await meansOf(z - 1, x >> 1, y >> 1) : null;
  if (!own || !before) return null;
  const at = (means: Uint8ClampedArray, column: number, row: number, color: number) =>
    means[(row * CELLS * 2 + column) * 4 + color];
  return Float32Array.from({ length: CELLS * CELLS * 3 }, (_, i) => {
    const [column, row, color] = [Math.floor(i / 3) % CELLS, Math.floor(i / 3 / CELLS), i % 3];
    const mean =
      squareOf(column * 2, row * 2, 2).reduce(
        (sum, [aside, below]) => sum + at(own, aside, below, color),
        0,
      ) / 4;
    return (
      toneOf(at(before, (x & 1) * CELLS + column, (y & 1) * CELLS + row, color)) - toneOf(mean)
    );
  });
}
const changeOf = once(async (z: number, x: number, y: number) =>
  changeFrom(await meansOf(z, x, y), z, x, y),
);

/**
 * Sum of the changes from the picture of the whole Earth down to the zoom before a picture, at the
 * middle of each of its cells. The pictures beside count too, so that no edge shows.
 */
async function changesBefore(zoom: number, column: number, row: number) {
  const sums = new Float32Array(CELLS * CELLS * 3);
  await Promise.all(
    Array.from({ length: Math.max(zoom - 1, 0) }, async (_, i) => {
      const z = i + 1;
      const world = 2 ** z;
      const axes = [column, row].map((place) =>
        Array.from({ length: CELLS }, (_, j) => {
          // Changes belong to the middle of their cell, and are even in between.
          const at = (place * CELLS + j + 0.5) * (world / 2 ** zoom) - 0.5;
          const first = Math.floor(at);
          return { cells: [first, first + 1], part: at - first };
        }),
      );
      const [across, down] = axes.map((places) => [
        ...new Set(places.flatMap(({ cells }) => cells.map((cell) => Math.floor(cell / CELLS)))),
      ]);
      const changes = new Map<string, Float32Array | null>();
      await Promise.all(
        down
          .filter((y) => y >= 0 && y < world)
          .flatMap((y) =>
            across.map(async (x) =>
              changes.set(`${x}/${y}`, await changeOf(z, x & (world - 1), y)),
            ),
          ),
      );
      const at = (x: number, y: number, color: number) =>
        changes.get(`${Math.floor(x / CELLS)}/${Math.floor(y / CELLS)}`)?.[
          ((y & (CELLS - 1)) * CELLS + (x & (CELLS - 1))) * 3 + color
        ] ?? 0;
      for (let j = 0; j < sums.length; j++) {
        const {
          cells: [left, right],
          part,
        } = axes[0][Math.floor(j / 3) % CELLS];
        const {
          cells: [top, bottom],
          part: low,
        } = axes[1][Math.floor(j / 3 / CELLS)];
        const color = j % 3;
        sums[j] += mixFour(
          at(left, top, color),
          at(right, top, color),
          at(left, bottom, color),
          at(right, bottom, color),
          part,
          low,
        );
      }
    }),
  );
  return sums;
}

const api = {
  /**
   * The picture of a tile as the map shows it, or `null` where there is none this fine. Pictures of
   * the same ground come from other seasons from a zoom to the next, or from a place to the one
   * beside. So each zoom only adds the details that the one before could not show: its broad tones
   * stay those of the zoom before, up to the picture of the whole Earth.
   */
  async photo(z: number, x: number, y: number) {
    const [picture, changes] = await Promise.all([load(z, x, y), changesBefore(z, x, y)]);
    if (!picture) return null;
    // At its own zoom, the pictures beside would be many more to load.
    const own = await changeFrom(read(picture, CELLS * 2).data, z, x, y);
    own?.forEach((change, i) => {
      changes[i] += change;
    });
    const image = read(picture, picture.width);
    changeTones(image.data, changes);
    const photo = await createImageBitmap(image);
    return transfer(photo, [photo]);
  },
};

export type PhotoApi = typeof api;
expose(api);
