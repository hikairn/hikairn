import { expect, test } from "vitest";
import type { Place } from "../src/index.ts";
import { Windows } from "../src/scene/Windows.ts";

const FINEST = 14;
const holds = (windows: Windows, { zoom, x, y }: Place) =>
  windows
    .places()
    .some(
      (place) =>
        place?.zoom === zoom && place.y === y && place.x === windows.copyOf({ zoom, x, y }).x,
    );
const tileOn = (x: number, y: number): Place => ({
  zoom: FINEST,
  x: Math.floor(x * 2 ** FINEST),
  y: Math.floor(y * 2 ** FINEST),
});

test("the ground goes on across the 180th meridian", () => {
  const edge = 1 - 0.1 / 2 ** FINEST;
  const windows = new Windows(FINEST, [edge, 0.4], [edge, 0.4]);
  const [west, east] = [tileOn(edge, 0.4), tileOn(0, 0.4)];
  expect([holds(windows, west), holds(windows, east)]).toEqual([true, true]);
  expect(windows.copyOf(east).x).toBe(west.x + 1);
});

test("the ground is there when the globe is seen from over a pole", () => {
  for (const pole of [-0.4, 1.4]) {
    const windows = new Windows(0, [0.5, pole], [0.5, pole]);
    expect(holds(windows, { zoom: 0, x: 0, y: 0 })).toBe(true);
  }
});
