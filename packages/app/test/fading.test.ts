import { expect, it } from "vitest";
import { isShown, placedBetween, shownAt, strengthAt } from "../src/map/fading.ts";
import { FIRST_ZOOM } from "../src/zooms.ts";

it("leaves as it comes in", () => {
  for (const step of [0, 0.25, 0.5, 1])
    expect(strengthAt(11 - step, 6, 11)).toBeCloseTo(strengthAt(6 + step, 6, 11));
  expect([6, 6.5, 7, 9, 10, 10.5, 11].map((zoom) => strengthAt(zoom, 6, 11))).toEqual([
    0, 0.5, 1, 1, 1, 0.5, 0,
  ]);
});

it("shows what is at the center of the view, and nothing before", () => {
  expect(shownAt(FIRST_ZOOM)).toBeNull();
  for (const after of [0.01, 0.5, 1, 4])
    expect(shownAt(FIRST_ZOOM + after)!.reach[0]).toBeGreaterThanOrEqual(1);
  // The list and the hint say that something shows exactly when the map shows it.
  for (const after of [-1, 0, 0.01, 1])
    expect(isShown(FIRST_ZOOM + after)).toBe(shownAt(FIRST_ZOOM + after) !== null);
});

it("does the same with names and icons", () => {
  expect(placedBetween(6, 11).zooms).toEqual({ minzoom: 6, maxzoom: 11 });
  expect(placedBetween(7).opacity).toEqual(["interpolate", ["linear"], ["zoom"], 7, 0, 8, 1]);
});
