import { addProtocol } from "maplibre-gl";
import { once } from "../data/fetch.ts";
import { PHOTO_TILES, tileUrl } from "../data/sources.ts";

const PHOTO = 256;
/** The map slows down with many small tiles, so photos are joined by four. */
const TILE = PHOTO * 2;
const FINEST = 19;
/** From this zoom on, Esri shows other pictures, taken closer to the ground and lighter than the distant ones. */
const CLOSE = 12;
/** Zoom from which the close pictures keep their own colours. Before it, they get closer to the distant ones at each zoom. */
const TRUE = 16;
/** Tones read across a distant photo. They are about 2 km apart: closer ones would follow fields and snow, which change between two pictures. */
const CELLS = 8;
/** Most a tone may lighten or darken a picture. */
const LIMIT = 1.5;

export const PHOTOS = "photo://{z}/{x}/{y}";
export const PHOTOS_ZOOM = FINEST - 1;

/** Light to add to a distant photo to match the close ones, learnt on 60 places. Esri darkens them zoom after zoom. White stays white. */
const light = (zoom: number) => [4 * (zoom - 5), 5 * (zoom - 5), 23 + 2 * (zoom - 5)].map((value) => Math.max(0, value));

async function load(z: number, x: number, y: number, signal?: AbortSignal) {
  const response = await fetch(tileUrl(PHOTO_TILES, z, x, y), { signal });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`Photos answered ${response.status}`);
  return createImageBitmap(await response.blob());
}

const quarters = <T>(read: (column: number, row: number, i: number) => T) => [0, 1, 2, 3].map((i) => read(i % 2, i >> 1, i));

function canvas(size: number) {
  const context = new OffscreenCanvas(size, size).getContext("2d", { alpha: false })!;
  context.imageSmoothingQuality = "high";
  return context;
}

function lighten(context: OffscreenCanvasRenderingContext2D, zoom: number) {
  context.globalCompositeOperation = "screen";
  context.fillStyle = `rgb(${light(zoom).join(" ")})`;
  context.fillRect(0, 0, context.canvas.width, context.canvas.height);
}

/** Logarithms of how much lighter the distant picture is than the close one, for each cell and colour of a distant photo. */
const compare = once(async (x: number, y: number) => {
  const [far, ...near] = await Promise.all([load(CLOSE - 1, x, y), ...quarters((column, row) => load(CLOSE, x * 2 + column, y * 2 + row))]);
  if (!far || near.includes(null)) return null;
  const [distant, close] = [canvas(CELLS), canvas(CELLS)];
  distant.drawImage(far, 0, 0, CELLS, CELLS);
  lighten(distant, CLOSE - 1);
  quarters((column, row, i) => close.drawImage(near[i]!, (column * CELLS) / 2, (row * CELLS) / 2, CELLS / 2, CELLS / 2));
  const [wanted, own] = [distant, close].map((context) => context.getImageData(0, 0, CELLS, CELLS).data);
  const limit = Math.log(LIMIT);
  return Float32Array.from(wanted, (value, i) => limit * Math.tanh(Math.log((value + 1) / (own[i] + 1)) / limit));
});

/** Brings a close picture towards the tones of the distant one, the more so as it is seen from afar. */
async function tone(context: OffscreenCanvasRenderingContext2D, zoom: number, x: number, y: number) {
  const share = 1 - (zoom - CLOSE + 1) / (TRUE - CLOSE + 1);
  // Tones belong to the middle of their cell and change evenly in between, so the cells beside the tile count too.
  const width = CELLS / 2 ** (zoom - CLOSE);
  const [left, top] = [x, y].map((place) => Math.floor(place * width - 0.5));
  const size = Math.ceil(width) + 2;
  const grid = canvas(size);
  const pixels = grid.createImageData(size, size);
  await Promise.all(Array.from({ length: size * size }, async (_, i) => {
    const [column, row] = [left + (i % size), top + Math.floor(i / size)];
    const cells = await compare(Math.floor(column / CELLS), Math.floor(row / CELLS));
    const at = ((row & (CELLS - 1)) * CELLS + (column & (CELLS - 1))) * 4;
    // Multiplying only darkens, so the tones are divided by the limit, then the whole picture is lightened by it.
    for (let colour = 0; colour < 3; colour++) pixels.data[i * 4 + colour] = (255 * Math.exp(cells ? share * cells[at + colour] : 0)) / LIMIT;
    pixels.data[i * 4 + 3] = 255;
  }));
  grid.putImageData(pixels, 0, 0);
  const cell = TILE / width;
  context.globalCompositeOperation = "multiply";
  context.drawImage(grid.canvas, left * cell - x * TILE, top * cell - y * TILE, size * cell, size * cell);
  context.globalCompositeOperation = "color-dodge";
  context.fillStyle = `rgb(${Array(3).fill(255 * (1 - 1 / LIMIT)).join(" ")})`;
  context.fillRect(0, 0, TILE, TILE);
}

addProtocol("photo", async ({ url }, { signal }) => {
  const [z, x, y] = url.split("://")[1].split("/").map(Number);
  const zoom = z + 1;
  const parts = await Promise.all(quarters((column, row) => load(zoom, x * 2 + column, y * 2 + row, signal)));
  // MapLibre then keeps showing the coarser tile.
  if (parts.every((part) => !part)) throw Object.assign(new Error(`No photo at ${url}`), { status: 404 });
  const context = canvas(TILE);
  const coarse = parts.includes(null) ? await load(z, x, y, signal) : null;
  if (coarse) context.drawImage(coarse, 0, 0, TILE, TILE);
  quarters((column, row, i) => parts[i] && context.drawImage(parts[i], column * PHOTO, row * PHOTO));
  if (zoom < CLOSE) lighten(context, zoom);
  else if (zoom < TRUE) await tone(context, zoom, x, y);
  return { data: context.canvas.transferToImageBitmap() };
});
