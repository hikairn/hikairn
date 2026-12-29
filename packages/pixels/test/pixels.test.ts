import { readFile } from "node:fs/promises";
import { expect, test } from "vitest";
import { open, toneOf } from "../src/pixels.ts";

const { instance } = await WebAssembly.instantiate(await readFile(new URL("../src/pixels.wasm", import.meta.url)));
const pixels = open(instance);

const SIZE = 64;
let seed = 1;
const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const picture = () => Uint8ClampedArray.from({ length: SIZE * SIZE * 4 }, (_, i) => (i % 4 === 3 ? 255 : random() * 256));

test("heights are those of the colours, without the sea", () => {
  const [colours, sea] = [picture(), picture()];
  const metres = Float32Array.from({ length: SIZE * SIZE }, (_, i) => colours[4 * i] * 256 + colours[4 * i + 1] + colours[4 * i + 2] / 256 - 32768);
  const read = pixels.readHeights(colours);
  expect(read.heights).toEqual(metres);
  expect([read.low, read.high]).toEqual([Math.min(...metres), Math.max(...metres)]);
  pixels.readHeights(colours, sea).heights.forEach((height, i) => expect(Math.abs(height - metres[i] * (1 - sea[4 * i] / 255))).toBeLessThan(0.01));
});

test("the red of a picture is read as it is", () => {
  const colours = picture();
  expect(pixels.readRed(colours)).toEqual(Uint8Array.from({ length: SIZE * SIZE }, (_, i) => colours[4 * i]));
});

test("tones change by what is asked, even between cells, and the opacity stays", () => {
  const [before, after] = [picture(), new Uint8ClampedArray(SIZE * SIZE * 4)];
  after.set(before);
  pixels.changeTones(after, new Float32Array(8 * 8 * 3));
  expect(after).toEqual(before);

  // The change grows by 0.1 from a cell to the next one on the right.
  pixels.changeTones(after, Float32Array.from({ length: 8 * 8 * 3 }, (_, i) => (Math.floor(i / 3) % 8) * 0.1));
  const [least, most] = [toneOf(0), toneOf(255)];
  after.forEach((value, i) => {
    if (i % 4 === 3) return expect(value).toBe(255);
    const cell = Math.floor((Math.floor(i / 4) % SIZE) / 8);
    const change = toneOf(value) - toneOf(before[i]);
    // One step of colour is up to 0.06 of tone.
    if (toneOf(value) > least && toneOf(value) < most) expect(change).toBeGreaterThan(cell * 0.1 - 0.12);
    expect(change).toBeLessThan(cell * 0.1 + 0.12);
  });
});
