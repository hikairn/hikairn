import { find, once } from "./fetch.ts";
import { changeTones } from "./photoTones.ts";
import { PHOTO_TILES, tileUrl } from "./sources.ts";

const PICTURE = 256;
/** The map slows down with many small tiles, so pictures are joined by four. */
export const PHOTO_SIZE = PICTURE * 2;
/** Tones read across a picture, in each direction. */
const CELLS = 4;
/** The same for a photo. */
const ACROSS = CELLS * 2;

/** One picture of the source. */
export async function load(z: number, x: number, y: number, options?: RequestInit) {
  const response = await find(tileUrl(PHOTO_TILES, z, x, y), options);
  return response && createImageBitmap(await response.blob());
}

export const quarters = <T>(read: (column: number, row: number, i: number) => T) => [0, 1, 2, 3].map((i) => read(i % 2, i >> 1, i));

function canvas(size: number) {
  const context = new OffscreenCanvas(size, size).getContext("2d", { alpha: false, willReadFrequently: true })!;
  context.imageSmoothingQuality = "high";
  return context;
}

/** Pictures on their way for a photo, so that nobody asks for them again. */
const coming = new Map<string, Promise<ImageBitmap | null>>();
export const keyOf = (z: number, x: number, y: number) => `${z}/${x}/${y}`;

function readMeans(picture: ImageBitmap) {
  const context = canvas(CELLS * 2);
  context.drawImage(picture, 0, 0, CELLS * 2, CELLS * 2);
  return context.getImageData(0, 0, CELLS * 2, CELLS * 2).data;
}

/** Mean colours of a picture, twice as fine as its own tones, for the four pictures that come after it. */
const meansOf = once(async (z: number, x: number, y: number) => {
  // The map may give up a photo whose tones others still need.
  const own = await coming.get(keyOf(z, x, y))?.catch(() => undefined);
  const picture = own === undefined ? await load(z, x, y) : own;
  return picture && readMeans(picture);
});

/** What woods send back, 5 % of the light. A colour darker than that says little, as haze and noise are as strong. */
const FAINT = 255 * 0.05 ** (1 / 2.2);
/** Adding to this makes a colour lighter or darker, and leaves black and white as they are. */
const toneOf = (value: number) => Math.log((value + FAINT) / (255 + FAINT - value));

/** How much lighter the picture before shows the same ground, for each cell and colour of a picture. */
const changeOf = once(async (z: number, x: number, y: number) => {
  const [own, before] = await Promise.all([meansOf(z, x, y), meansOf(z - 1, x >> 1, y >> 1)]);
  if (!own || !before) return null;
  const at = (means: Uint8ClampedArray, column: number, row: number, colour: number) => means[(row * CELLS * 2 + column) * 4 + colour];
  return Float32Array.from({ length: CELLS * CELLS * 3 }, (_, i) => {
    const [column, row] = [Math.floor(i / 3) % CELLS, Math.floor(i / 3 / CELLS)];
    const mean = quarters((right, down) => at(own, column * 2 + right, row * 2 + down, i % 3)).reduce((sum, value) => sum + value) / 4;
    return toneOf(at(before, (x & 1) * CELLS + column, (y & 1) * CELLS + row, i % 3)) - toneOf(mean);
  });
});

/**
 * Sum of the changes from the picture of the whole Earth down to a zoom, at the middle of each cell of a photo. The pictures beside it count
 * too, so that no edge shows, but not at its own zoom: there, they would be many more to load.
 */
async function changesDownTo(zoom: number, column: number, row: number) {
  const sums = new Float32Array(ACROSS * ACROSS * 3);
  await Promise.all(Array.from({ length: zoom }, async (_, i) => {
    const z = i + 1;
    const world = 2 ** z;
    const axes = [column, row].map((place) => {
      const own = [place * ACROSS, place * ACROSS + ACROSS - 1];
      return Array.from({ length: ACROSS }, (_, j) => {
        // Changes belong to the middle of their cell, and are even in between.
        const at = (place * ACROSS + j + 0.5) * (world / 2 ** zoom) - 0.5;
        const cells = [Math.floor(at), Math.floor(at) + 1].map((cell) => (z === zoom ? Math.min(Math.max(cell, own[0]), own[1]) : cell));
        return { cells, part: at - Math.floor(at) };
      });
    });
    const [across, down] = axes.map((places) => [...new Set(places.flatMap(({ cells }) => cells.map((cell) => Math.floor(cell / CELLS))))]);
    const changes = new Map<string, Float32Array | null>();
    await Promise.all(down.filter((y) => y >= 0 && y < world).flatMap((y) => across.map(async (x) => changes.set(`${x}/${y}`, await changeOf(z, x & (world - 1), y)))));
    const at = (x: number, y: number, colour: number) => changes.get(`${Math.floor(x / CELLS)}/${Math.floor(y / CELLS)}`)?.[((y & (CELLS - 1)) * CELLS + (x & (CELLS - 1))) * 3 + colour] ?? 0;
    for (let j = 0; j < sums.length; j++) {
      const { cells: [left, right], part } = axes[0][Math.floor(j / 3) % ACROSS];
      const { cells: [top, bottom], part: low } = axes[1][Math.floor(j / 3 / ACROSS)];
      const [high, under] = [top, bottom].map((y) => at(left, y, j % 3) * (1 - part) + at(right, y, j % 3) * part);
      sums[j] += high * (1 - low) + under * low;
    }
  }));
  return sums;
}

/**
 * Pictures of the same ground come from other flights and other seasons from a zoom to the next, or from a place to the one beside. So each
 * zoom only adds the details that the one before could not show: its broad tones stay those of the zoom before, up to the picture of the whole Earth.
 */
const gainsOf = async (zoom: number, x: number, y: number) => (await changesDownTo(zoom, x, y)).map(Math.exp);

const photo = canvas(PHOTO_SIZE);

/** The photo of a tile as the map shows it, or `null` where there is none this fine. */
export async function drawPhoto(z: number, x: number, y: number, signal?: AbortSignal) {
  const zoom = z + 1;
  const keys = quarters((column, row) => keyOf(zoom, x * 2 + column, y * 2 + row));
  const asked = quarters((column, row) => load(zoom, x * 2 + column, y * 2 + row, { signal }));
  asked.forEach((picture, i) => coming.set(keys[i], picture));
  try {
    const [gains, ...parts] = await Promise.all([gainsOf(zoom, x, y), ...asked]);
    if (parts.every((part) => !part)) return null;
    const coarse = parts.includes(null) ? await load(z, x, y, { signal }) : null;
    const half = PICTURE / 2;
    quarters((column, row, i) => {
      const place = [column * PICTURE, row * PICTURE, PICTURE, PICTURE] as const;
      const part = parts[i];
      if (part) photo.drawImage(part, ...place);
      else if (coarse) photo.drawImage(coarse, column * half, row * half, half, half, ...place);
    });
    const pixels = photo.getImageData(0, 0, PHOTO_SIZE, PHOTO_SIZE);
    changeTones(pixels.data, gains);
    photo.putImageData(pixels, 0, 0);
    // It leaves an empty canvas for the next one.
    return photo.canvas.transferToImageBitmap();
  } finally {
    for (const [i, key] of keys.entries()) if (coming.get(key) === asked[i]) coming.delete(key);
  }
}
