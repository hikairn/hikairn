import { expect, it } from "vitest";
import { placedBetween, shownAt, strengthAt } from "../src/map/fading.ts";

it("leaves as it comes in", () => {
  for (const step of [0, 0.25, 0.5, 1]) expect(strengthAt(11 - step, 6, 11)).toBeCloseTo(strengthAt(6 + step, 6, 11));
  expect([6, 6.5, 7, 9, 10, 10.5, 11].map((zoom) => strengthAt(zoom, 6, 11))).toEqual([0, 0.5, 1, 1, 1, 0.5, 0]);
});

it("shows what is at the center of the view, and nothing before", () => {
  expect(shownAt(11)).toBeNull();
  for (const zoom of [11.01, 11.5, 12, 15]) expect(shownAt(zoom)!.reach[0]).toBeGreaterThanOrEqual(1);
});

it("does the same with names and icons", () => {
  expect(placedBetween(6, 11).zooms).toEqual({ minzoom: 6, maxzoom: 11 });
  expect(placedBetween(7).opacity).toEqual(["interpolate", ["linear"], ["zoom"], 7, 0, 8, 1]);
});
