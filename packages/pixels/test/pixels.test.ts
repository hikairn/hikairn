import { readFile } from "node:fs/promises";
import { expect, test } from "vitest";
import { open, toneOf } from "../src/pixels.ts";

const { instance } = await WebAssembly.instantiate(await readFile(new URL("../src/pixels.wasm", import.meta.url)));
const pixels = open(instance);

const SIZE = 64;
let seed = 1;
const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const picture = () => Uint8ClampedArray.from({ length: SIZE * SIZE * 4 }, (_, i) => (i % 4 === 3 ? 255 : random() * 256));

test("heights are those of the colors", () => {
  const colors = picture();
  const meters = Float32Array.from({ length: SIZE * SIZE }, (_, i) => colors[4 * i] * 256 + colors[4 * i + 1] + colors[4 * i + 2] / 256 - 32768);
  const read = pixels.readHeights(colors);
  expect(read.heights).toEqual(meters);
  expect([read.low, read.high]).toEqual([Math.min(...meters), Math.max(...meters)]);
});

test("the red of a picture is read as it is", () => {
  const colors = picture();
  expect(pixels.readRed(colors)).toEqual(Uint8Array.from({ length: SIZE * SIZE }, (_, i) => colors[4 * i]));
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
    // One step of color is up to 0.06 of tone.
    if (toneOf(value) > least && toneOf(value) < most) expect(change).toBeGreaterThan(cell * 0.1 - 0.12);
    expect(change).toBeLessThan(cell * 0.1 + 0.12);
  });
});
