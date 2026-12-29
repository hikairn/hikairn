/** What `assembly/index.ts` exports. Places in the memory are in bytes. */
interface Exports extends WebAssembly.Exports {
  memory: WebAssembly.Memory;
  low: WebAssembly.Global<"f32">;
  high: WebAssembly.Global<"f32">;
  start(): number;
  heights(pixels: number, sea: number, to: number, count: number): void;
  red(pixels: number, to: number, count: number): void;
  tones(pixels: number, gains: number, row: number, size: number, across: number, faint: number): void;
}
type Bytes = Uint8Array | Uint8ClampedArray;

/** Power by which screens darken the colours that they are given. */
const GAMMA = 2.2;
/** What haze and noise add to any colour, 5 % of the light. */
const FAINT = 255 * 0.05 ** (1 / GAMMA);
/** Bytes that the memory grows by, a rule of WebAssembly. */
const PAGE = 65536;
/** Adding to this makes a colour lighter or darker, the less the closer it is to black or to white. */
export const toneOf = (value: number) => Math.log((value + FAINT) / (255 + FAINT - value));

/** Work on whole pictures, several pixels at a time. Pictures are red, green, blue and opacity, and have a multiple of 16 pixels. */
export function open(instance: WebAssembly.Instance) {
  const { memory, low, high, start, heights, red, tones } = instance.exports as Exports;
  const first = start();

  /** Makes room for some bytes. */
  const hold = (bytes: number) => {
    const missing = first + bytes - memory.buffer.byteLength;
    if (missing > 0) memory.grow(Math.ceil(missing / PAGE));
  };
  const put = (bytes: Bytes, at: number) => new Uint8Array(memory.buffer).set(bytes, at);

  /** Heights in metres of a Terrarium picture, brought to 0 where `sea` is red, with the lowest and the highest. */
  function readHeights(pixels: Bytes, sea?: Bytes | null) {
    const { length } = pixels;
    hold(3 * length);
    put(pixels, first);
    if (sea) put(sea, first + length);
    heights(first, sea ? first + length : 0, first + 2 * length, length / 4);
    return { heights: new Float32Array(memory.buffer, first + 2 * length, length / 4).slice(), low: low.value, high: high.value };
  }

  /** How red each pixel is. */
  function readRed(pixels: Bytes) {
    const { length } = pixels;
    hold(length * 1.25);
    put(pixels, first);
    red(first, first + length, length / 4);
    return new Uint8Array(memory.buffer, first + length, length / 4).slice();
  }

  /** Adds to the tones of a square picture. The changes are for the three colours in each cell of a grid laid over it. */
  function changeTones(pixels: Bytes, changes: Float32Array) {
    const cells = changes.length / 3;
    const size = Math.sqrt(pixels.length / 4);
    hold(pixels.length + 16 * (cells + size));
    put(pixels, first);
    const gains = new Float32Array(memory.buffer, first + pixels.length, 4 * cells);
    for (let i = 0; i < changes.length; i++) gains[Math.floor(i / 3) * 4 + (i % 3)] = Math.exp(changes[i]);
    tones(first, gains.byteOffset, gains.byteOffset + gains.byteLength, size, Math.sqrt(cells), FAINT);
    pixels.set(new Uint8Array(memory.buffer, first, pixels.length));
  }

  return { readHeights, readRed, changeTones };
}
