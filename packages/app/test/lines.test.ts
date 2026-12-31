import { fromTile } from "@hikairn/engine";
import { expect, test } from "vitest";
import {
  layOut,
  LEVEL_BITS,
  type Levels,
  type Line,
  POINT_SIZE,
  SHIFTS,
} from "../src/data/lines.ts";

const SEGMENTS = 100;
const EASY: Levels = { grade: 0, exposure: 0, slope: 1 };

/** A straight way across a tile, with a level for each of its segments. */
const wayIn = (zoom: number, levels: Line["levels"]): Line => ({
  points: Array.from({ length: SEGMENTS + 1 }, (_, i) =>
    fromTile([0.2 + (0.6 * i) / SEGMENTS, 0.5], zoom),
  ),
  levels,
});

/** The levels that are drawn at a part of the tile, from its west. */
function drawnAt(values: Float32Array, across: number) {
  for (let at = POINT_SIZE; at + 2 * POINT_SIZE < values.length; at += POINT_SIZE) {
    if (values[at] > across || values[at + POINT_SIZE] < across) continue;
    const read = (shift: number) => ((values[at + 3] >> shift) & LEVEL_BITS) - 1;
    return {
      grade: read(SHIFTS.grade),
      exposure: read(SHIFTS.exposure),
      slope: read(SHIFTS.slope),
    };
  }
}
const middleOf = (segment: number) => 0.2 + (0.6 * (segment + 0.5)) / SEGMENTS;

test("a short hard passage still shows from afar, where lines have fewer points", () => {
  const hard: Record<number, Levels> = {
    30: { ...EASY, grade: 5 },
    60: { ...EASY, exposure: 4 },
    80: { ...EASY, slope: 3 },
  };
  const values = layOut([wayIn(8, (segment) => hard[segment] ?? EASY)], 8, 0, 0);
  expect(values.length / POINT_SIZE).toBeLessThan(SEGMENTS);
  expect(drawnAt(values, middleOf(30))?.grade).toBe(5);
  expect(drawnAt(values, middleOf(60))?.exposure).toBe(4);
  expect(drawnAt(values, middleOf(80))?.slope).toBe(3);
});
