import { BRIGHTNESS_SIZE } from "@rando/scene/source";
import { expose, transfer } from "comlink";
import { readBrightness } from "./brightness.ts";
import { drawPhoto } from "./photo.ts";

/** Photos whose brightness is remembered. Each takes 64 kB. */
const REMEMBERED = 300;
/** Levels above and below a place where a photo of it is still worth looking for. */
const COARSER = 4;
const FINER = 3;

const stops = new Map<number, AbortController>();
/** Brightness of the last photos drawn for the map, the oldest first. */
const drawn = new Map<string, Uint8Array>();
const keyOf = (z: number, x: number, y: number) => `${z}/${x}/${y}`;

/** Draws the photos of the map away from the page, and remembers how bright they are, so that their light can be found without asking for them again. */
const api = {
  async draw(id: number, z: number, x: number, y: number) {
    const stop = new AbortController();
    stops.set(id, stop);
    try {
      const photo = await drawPhoto(z, x, y, stop.signal);
      if (!photo) return null;
      const key = keyOf(z, x, y);
      drawn.delete(key);
      drawn.set(key, readBrightness(photo, BRIGHTNESS_SIZE));
      if (drawn.size > REMEMBERED) drawn.delete(drawn.keys().next().value!);
      const picture = photo.transferToImageBitmap();
      return transfer(picture, [picture]);
    } finally {
      stops.delete(id);
    }
  },

  stop: (id: number) => stops.get(id)?.abort(),

  /**
   * Brightness of a place as the map shows it, and the zoom of the photo that it comes from. It is made of the photos of this zoom and of
   * finer ones, and what they leave out comes from a coarser one. It is 0 where there is no photo.
   */
  brightness(z: number, x: number, y: number) {
    const own = drawn.has(keyOf(z, x, y));
    const fine = gather(z, x, y, FINER);
    if (fine && (own || !fine.includes(0))) return { zoom: own ? z : z + 1, brightness: fine };
    for (let up = 1; up <= Math.min(COARSER, z); up++) {
      const photo = drawn.get(keyOf(z - up, x >> up, y >> up));
      if (!photo) continue;
      const coarse = enlarge(photo, x & (2 ** up - 1), y & (2 ** up - 1), 2 ** up);
      return { zoom: fine ? z + 1 : z - up, brightness: fine ? coarse.map((value, i) => fine[i] || value) : coarse };
    }
    return fine && { zoom: z + 1, brightness: fine };
  },
};

/** The photo of a place, or those inside it as one, with 0 where there is none. */
function gather(z: number, x: number, y: number, finer: number): Uint8Array | null {
  const own = drawn.get(keyOf(z, x, y));
  if (own || !finer) return own ?? null;
  const quarters = [0, 1, 2, 3].map((i) => gather(z + 1, x * 2 + (i % 2), y * 2 + (i >> 1), finer - 1));
  return quarters.some(Boolean) ? join(quarters) : null;
}

/** One of the squares of a photo cut in `by` × `by`, at full size. */
function enlarge(photo: Uint8Array, column: number, row: number, by: number) {
  const at = (x: number, y: number) => photo[Math.min(Math.max(y, 0), BRIGHTNESS_SIZE - 1) * BRIGHTNESS_SIZE + Math.min(Math.max(x, 0), BRIGHTNESS_SIZE - 1)];
  return Uint8Array.from({ length: photo.length }, (_, i) => {
    const x = (column * BRIGHTNESS_SIZE + (i % BRIGHTNESS_SIZE) + 0.5) / by - 0.5;
    const y = (row * BRIGHTNESS_SIZE + Math.floor(i / BRIGHTNESS_SIZE) + 0.5) / by - 0.5;
    const [left, top] = [Math.floor(x), Math.floor(y)];
    const [right, down] = [x - left, y - top];
    return (at(left, top) * (1 - right) + at(left + 1, top) * right) * (1 - down) + (at(left, top + 1) * (1 - right) + at(left + 1, top + 1) * right) * down;
  });
}

/** Four photos as one. */
function join(quarters: (Uint8Array | null)[]) {
  const half = BRIGHTNESS_SIZE / 2;
  return Uint8Array.from({ length: BRIGHTNESS_SIZE ** 2 }, (_, i) => {
    const [x, y] = [i % BRIGHTNESS_SIZE, Math.floor(i / BRIGHTNESS_SIZE)];
    const photo = quarters[Math.floor(y / half) * 2 + Math.floor(x / half)];
    if (!photo) return 0;
    const from = (y % half) * 2 * BRIGHTNESS_SIZE + (x % half) * 2;
    const four = [photo[from], photo[from + 1], photo[from + BRIGHTNESS_SIZE], photo[from + BRIGHTNESS_SIZE + 1]];
    return four.includes(0) ? 0 : (four[0] + four[1] + four[2] + four[3]) / 4;
  });
}

export type PhotoApi = typeof api;
expose(api);
