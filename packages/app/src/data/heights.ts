import { TILE_SIZE } from "@rando/engine";
import { decode, load } from "lerc";
import decoderUrl from "lerc/lerc-wasm.wasm?url";
import { RELIEF_TILES, tileUrl } from "./sources.ts";

/** Esri gives the heights of the corners of the pixels, so its tiles of 256 pixels hold 257 heights a side. */
const PART = TILE_SIZE / 2;
const CORNERS = PART + 1;

const ready = load({ locateFile: () => decoderUrl });

async function loadCorners(z: number, x: number, y: number) {
  const response = await fetch(tileUrl(RELIEF_TILES, z, x, y));
  if (!response.ok) throw new Error(`Relief answered ${response.status}`);
  const bytes = await response.arrayBuffer();
  await ready;
  const { pixels, validPixelCount } = decode(bytes);
  return validPixelCount ? pixels[0] : null;
}

/** Height between four corners. */
function between(corners: ArrayLike<number>, x: number, y: number) {
  const at = Math.floor(y) * CORNERS + Math.floor(x);
  const [right, down] = [x % 1, y % 1];
  const top = corners[at] * (1 - right) + corners[at + 1] * right;
  return top * (1 - down) + (corners[at + CORNERS] * (1 - right) + corners[at + CORNERS + 1] * right) * down;
}

/** Heights in metres at the middle of the pixels, row by row, or `null` where a coarser tile is the finest there is. */
export async function loadHeights(z: number, x: number, y: number): Promise<Float32Array | null> {
  const parts = await Promise.all([0, 1, 2, 3].map((i) => loadCorners(z + 1, x * 2 + (i % 2), y * 2 + (i >> 1))));
  if (parts.every((part) => !part)) return null;
  const coarse = parts.includes(null) ? await loadCorners(z, x, y) : null;
  const heights = new Float32Array(TILE_SIZE * TILE_SIZE);
  parts.forEach((part, i) => {
    const corners = part ?? coarse;
    if (!corners) return;
    const [left, top] = [(i % 2) * PART, (i >> 1) * PART];
    const place = (pixel: number, start: number) => (part ? pixel + 0.5 : (start + pixel + 0.5) / 2);
    for (let row = 0; row < PART; row++) {
      for (let column = 0; column < PART; column++) {
        heights[(top + row) * TILE_SIZE + left + column] = between(corners, place(column, left), place(row, top));
      }
    }
  });
  return heights;
}
