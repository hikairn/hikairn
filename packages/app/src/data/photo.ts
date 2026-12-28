import { find, once } from "./fetch.ts";
import { PHOTO_TILES, tileUrl } from "./sources.ts";

const PICTURE = 256;
/** The map slows down with many small tiles, so pictures are joined by four. */
export const PHOTO_SIZE = PICTURE * 2;
/** Tones read across a picture, in each direction. */
const CELLS = 4;
/** The same for a photo. */
const ACROSS = CELLS * 2;

/** One picture of the source. */
export async function load(z: number, x: number, y: number, signal?: AbortSignal) {
  const response = await find(tileUrl(PHOTO_TILES, z, x, y), { signal });
  return response && createImageBitmap(await response.blob());
}

const quarters = <T>(read: (column: number, row: number, i: number) => T) => [0, 1, 2, 3].map((i) => read(i % 2, i >> 1, i));

function canvas(size: number) {
  const context = new OffscreenCanvas(size, size).getContext("2d", { alpha: false, willReadFrequently: true })!;
  context.imageSmoothingQuality = "high";
  return context;
}

/** Mean colours of the pictures drawn so far, twice as fine as their own tones, for the four pictures that come after each. */
const means = new Map<string, Uint8ClampedArray>();
const keyOf = (z: number, x: number, y: number) => `${z}/${x}/${y}`;

function readMeans(picture: ImageBitmap) {
  const context = canvas(CELLS * 2);
  context.drawImage(picture, 0, 0, CELLS * 2, CELLS * 2);
  return context.getImageData(0, 0, CELLS * 2, CELLS * 2).data;
}

const meansOf = once(async (z: number, x: number, y: number) => {
  const picture = means.has(keyOf(z, x, y)) ? null : await load(z, x, y);
  return means.get(keyOf(z, x, y)) ?? (picture && readMeans(picture));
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
async function keepTones(context: OffscreenCanvasRenderingContext2D, zoom: number, x: number, y: number) {
  const gains = (await changesDownTo(zoom, x, y)).map(Math.exp);
  const picture = context.getImageData(0, 0, PHOTO_SIZE, PHOTO_SIZE);
  const { data } = picture;
  // Between the cells, along each row of pixels, then down.
  const parts = Array.from({ length: PHOTO_SIZE }, (_, i) => {
    const place = Math.min(Math.max(((i + 0.5) * ACROSS) / PHOTO_SIZE - 0.5, 0), ACROSS - 1);
    const first = Math.min(Math.floor(place), ACROSS - 2);
    return [first, place - first];
  });
  for (let i = 0; i < data.length; i += 4) {
    const [left, right] = parts[(i / 4) % PHOTO_SIZE];
    const [top, low] = parts[Math.floor(i / 4 / PHOTO_SIZE)];
    const from = (top * ACROSS + left) * 3;
    for (let colour = 0; colour < 3; colour++) {
      const at = from + colour;
      const gain = (gains[at] * (1 - right) + gains[at + 3] * right) * (1 - low) + (gains[at + ACROSS * 3] * (1 - right) + gains[at + ACROSS * 3 + 3] * right) * low;
      data[i + colour] = (255 * gain * data[i + colour]) / (255 + (gain - 1) * data[i + colour]);
    }
  }
  context.putImageData(picture, 0, 0);
}

/** The photo of a tile as the map shows it, or `null` where there is none this fine. */
export async function drawPhoto(z: number, x: number, y: number, signal?: AbortSignal) {
  const zoom = z + 1;
  const parts = await Promise.all(quarters((column, row) => load(zoom, x * 2 + column, y * 2 + row, signal)));
  if (parts.every((part) => !part)) return null;
  quarters((column, row, i) => parts[i] && means.set(keyOf(zoom, x * 2 + column, y * 2 + row), readMeans(parts[i])));
  const context = canvas(PHOTO_SIZE);
  const coarse = parts.includes(null) ? await load(z, x, y, signal) : null;
  if (coarse) context.drawImage(coarse, 0, 0, PHOTO_SIZE, PHOTO_SIZE);
  quarters((column, row, i) => parts[i] && context.drawImage(parts[i], column * PICTURE, row * PICTURE, PICTURE, PICTURE));
  await keepTones(context, zoom, x, y);
  return context.canvas;
}
