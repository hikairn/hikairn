import { start } from "./start.ts";

type Bytes = Uint8Array | Uint8ClampedArray;

/** Power by which screens darken the colors that they are given. */
const GAMMA = 2.2;
/** What haze and noise add to any color, 5 % of the light. */
const FAINT = 255 * 0.05 ** (1 / GAMMA);
/** Bytes that the memory grows by, a rule of WebAssembly. */
const PAGE = 65536;
/** Adding to this makes a color lighter or darker, the less the closer it is to black or to white. */
export const toneOf = (value: number) => Math.log((value + FAINT) / (255 + FAINT - value));

/**
 * Pictures are red, green, blue and opacity, and have a multiple of 16 pixels. All of them go
 * through the same memory, one at a time.
 */
let shared: ReturnType<typeof start> | undefined;

/** The code, with room for some bytes from the first one that is free. */
function hold(bytes: number) {
  const code = (shared ??= start());
  const first = code.start();
  const missing = first + bytes - code.memory.buffer.byteLength;
  if (missing > 0) code.memory.grow(Math.ceil(missing / PAGE));
  return { code, first, memory: code.memory.buffer };
}

/** How red each pixel is. */
export function readRed(pixels: Bytes) {
  const { length } = pixels;
  const { code, first, memory } = hold(length * 1.25);
  new Uint8Array(memory).set(pixels, first);
  code.red(first, first + length, length / 4);
  return new Uint8Array(memory, first + length, length / 4).slice();
}

/**
 * Heights that the colors of a Terrarium picture stand for, in meters, with the lowest and the
 * highest.
 */
export function readHeights(pixels: Bytes) {
  const { length } = pixels;
  const { code, first, memory } = hold(length);
  new Uint8Array(memory).set(pixels, first);
  code.heights(first, length / 4);
  const heights = new Float32Array(memory, first, length / 4).slice();
  return { heights, low: code.low.value, high: code.high.value };
}

/**
 * Adds to the tones of a square picture. The changes are for the three colors in each cell of a
 * grid laid over it.
 */
export function changeTones(pixels: Bytes, changes: Float32Array) {
  const cells = changes.length / 3;
  const size = Math.sqrt(pixels.length / 4);
  const { code, first, memory } = hold(pixels.length + 16 * (cells + size));
  new Uint8Array(memory).set(pixels, first);
  const gains = new Float32Array(memory, first + pixels.length, 4 * cells);
  for (let i = 0; i < changes.length; i++)
    gains[Math.floor(i / 3) * 4 + (i % 3)] = Math.exp(changes[i]);
  code.tones(
    first,
    gains.byteOffset,
    gains.byteOffset + gains.byteLength,
    size,
    Math.sqrt(cells),
    FAINT,
  );
  pixels.set(new Uint8Array(memory, first, pixels.length));
}
