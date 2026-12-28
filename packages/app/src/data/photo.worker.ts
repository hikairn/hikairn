import { SHOWN_SIZE } from "@rando/scene/source";
import { expose, transfer } from "comlink";
import { drawPhoto } from "./photo.ts";

/** Photos of which a small copy is remembered. Each takes 256 kB. */
const REMEMBERED = 300;
/** Levels above and below a place where a photo of it is still worth looking for. */
const COARSER = 4;
const FINER = 5;

const stops = new Map<number, AbortController>();
/** Small copies of the last photos drawn for the map, the oldest first. */
const drawn = new Map<string, ImageBitmap>();
const keyOf = (z: number, x: number, y: number) => `${z}/${x}/${y}`;

/** Where small copies are made. They stay out of the graphics card, as their pixels are read. */
const context = new OffscreenCanvas(SHOWN_SIZE, SHOWN_SIZE).getContext("2d", { willReadFrequently: true })!;
context.imageSmoothingQuality = "high";

function forget(key: string) {
  drawn.get(key)?.close();
  drawn.delete(key);
}

/** Draws the photos of the map away from the page, and remembers small copies, so that the scene can look at them without asking for them again. */
const api = {
  async draw(id: number, z: number, x: number, y: number) {
    const stop = new AbortController();
    stops.set(id, stop);
    try {
      const photo = await drawPhoto(z, x, y, stop.signal);
      if (!photo) return null;
      const key = keyOf(z, x, y);
      forget(key);
      context.drawImage(photo, 0, 0, SHOWN_SIZE, SHOWN_SIZE);
      drawn.set(key, context.canvas.transferToImageBitmap());
      if (drawn.size > REMEMBERED) forget(drawn.keys().next().value!);
      return transfer(photo, [photo]);
    } finally {
      stops.delete(id);
    }
  },

  stop: (id: number) => stops.get(id)?.abort(),

  /**
   * A place as the map shows it, and the zoom of the photo that it comes from. It is made of the photos of this zoom and of finer ones, over
   * a coarser one. It is transparent where there is none.
   */
  shown(z: number, x: number, y: number) {
    context.clearRect(0, 0, SHOWN_SIZE, SHOWN_SIZE);
    const up = Array.from({ length: Math.min(COARSER, z) }, (_, i) => i + 1).find((up) => drawn.has(keyOf(z - up, x >> up, y >> up)));
    if (up) {
      const size = SHOWN_SIZE / 2 ** up;
      const [left, top] = [x, y].map((place) => (place & (2 ** up - 1)) * size);
      context.drawImage(drawn.get(keyOf(z - up, x >> up, y >> up))!, left, top, size, size, 0, 0, SHOWN_SIZE, SHOWN_SIZE);
    }
    const fine = cover(z, x, y, FINER, 0, 0, SHOWN_SIZE);
    if (!up && !fine) return null;
    const pixels = new Uint8Array(context.getImageData(0, 0, SHOWN_SIZE, SHOWN_SIZE).data.buffer);
    return transfer({ zoom: drawn.has(keyOf(z, x, y)) ? z : fine ? z + 1 : z - up!, pixels }, [pixels.buffer]);
  },
};

/** Draws the photo of a place in a square, or those inside it. Says whether there was any. */
function cover(z: number, x: number, y: number, finer: number, left: number, top: number, size: number): boolean {
  const own = drawn.get(keyOf(z, x, y));
  if (own) context.drawImage(own, left, top, size, size);
  if (own || !finer) return Boolean(own);
  const half = size / 2;
  return [0, 1, 2, 3].map((i) => cover(z + 1, x * 2 + (i % 2), y * 2 + (i >> 1), finer - 1, left + (i % 2) * half, top + (i >> 1) * half, half)).some(Boolean);
}

export type PhotoApi = typeof api;
expose(api);
