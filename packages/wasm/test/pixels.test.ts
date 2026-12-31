import { expect, test } from "vitest";
import { changeTones, readHeights, readRed, toneOf } from "../src/index.ts";

const SIZE = 64;
let seed = 1;
const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const picture = () =>
  Uint8ClampedArray.from({ length: SIZE * SIZE * 4 }, (_, i) =>
    i % 4 === 3 ? 255 : random() * 256,
  );

test("the red of a picture is read as it is", () => {
  const colors = picture();
  expect(readRed(colors)).toEqual(
    Uint8Array.from({ length: SIZE * SIZE }, (_, i) => colors[4 * i]),
  );
});

test("the colors of the relief are read as heights in meters", () => {
  // From 50 m under the sea, up by 100 m to the east and by 7.5 m to the south for each pixel.
  const side = 16;
  const expected = Array.from(
    { length: side ** 2 },
    (_, i) => (i % side) * 100 + Math.floor(i / side) * 7.5 - 50,
  );
  const colors = expected.flatMap((height) => {
    const steps = (height + 32768) * 256;
    return [steps >> 16, (steps >> 8) & 255, steps & 255, 255];
  });
  const { heights, low, high } = readHeights(Uint8Array.from(colors));
  expect([...heights]).toEqual(expected);
  expect([low, high]).toEqual([-50, 1562.5]);
});

test("tones change by what is asked, even between cells, and the opacity stays", () => {
  const [before, after] = [picture(), new Uint8ClampedArray(SIZE * SIZE * 4)];
  after.set(before);
  changeTones(after, new Float32Array(8 * 8 * 3));
  expect(after).toEqual(before);

  // The change grows by 0.1 from a cell to the next one on the right.
  changeTones(
    after,
    Float32Array.from({ length: 8 * 8 * 3 }, (_, i) => (Math.floor(i / 3) % 8) * 0.1),
  );
  const [least, most] = [toneOf(0), toneOf(255)];
  after.forEach((value, i) => {
    if (i % 4 === 3) return expect(value).toBe(255);
    const cell = Math.floor((Math.floor(i / 4) % SIZE) / 8);
    const change = toneOf(value) - toneOf(before[i]);
    // One step of color is up to 0.06 of tone.
    if (toneOf(value) > least && toneOf(value) < most)
      expect(change).toBeGreaterThan(cell * 0.1 - 0.12);
    expect(change).toBeLessThan(cell * 0.1 + 0.12);
  });
});
