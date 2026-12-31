import { readFile } from "node:fs/promises";
import { expect, test } from "vitest";
import { HOST, readerOf } from "../src/webp.ts";

const SIDE = 16;
/**
 * A slope that goes up by 100 m to the east and by 7.5 m to the south for each pixel, from 50 m
 * under the sea.
 */
const SLOPE =
  "UklGRlgAAABXRUJQVlA4TEwAAAAvD8ADAM1lRP9jV/AoeP/DwrhtG0nPmUKn3m1qDvcSvfYSBARFlrs+gBHXRgYiiig2EY/dWBuu9xmteMdW0x1r4uE+4Kx4JyrescQz";
const { instance } = await WebAssembly.instantiate(
  await readFile(new URL("../dist/webp.wasm", import.meta.url)),
  HOST,
);
const read = readerOf(instance, SIDE ** 2);
const bytes = (text: string) =>
  Uint8Array.from(atob(text), (letter) => letter.charCodeAt(0)).buffer;

test("a picture of the relief gives its heights in meters", () => {
  const { heights, low, high } = read(bytes(SLOPE));
  expect([...heights]).toEqual(
    Array.from({ length: SIDE ** 2 }, (_, i) => (i % SIDE) * 100 + Math.floor(i / SIDE) * 7.5 - 50),
  );
  expect([low, high]).toEqual([-50, 1562.5]);
});

test("anything else is refused", () => {
  expect(() => read(bytes(SLOPE.slice(0, 40)))).toThrow("no heights");
});
