import { expect, test } from "vitest";
import { bestOf, partsOf, statisticsOf } from "../src/data/activities.ts";
import type { Saved } from "../src/data/saved.ts";

const walk = (id: string, date: Date, distance: number, ascent: number): Saved => ({
  id,
  name: id,
  made: +date,
  trace: new Uint8Array(),
  stops: [],
  outing: true,
  summary: { distance, ascent, descent: 0, hours: 2, grade: 1, estimated: false },
});
const walks = [
  walk("winter", new Date(2025, 11, 31, 23, 59), 5000, 900),
  walk("new year", new Date(2026, 0, 1), 8000, 100),
  walk("summer", new Date(2026, 6, 14, 9), 12_000, 700),
];

test("a span has all its parts, side by side", () => {
  expect(partsOf("month", +new Date(2028, 1, 10), 0)).toHaveLength(29);
  const year = partsOf("year", +new Date(2026, 5, 1), 0);
  expect(year).toHaveLength(12);
  year.slice(1).forEach(({ from }, i) => expect(from).toBe(year[i].to));
});

test("each activity counts once, in its own year and month", () => {
  const { hikes, totals, parts } = statisticsOf(walks, "year", +new Date(2026, 3, 1));
  expect(hikes.map(({ id }) => id)).toEqual(["new year", "summer"]);
  expect(totals).toMatchObject({ distance: 20_000, ascent: 800, hours: 4 });
  expect(parts.map((part) => part.totals.distance)).toEqual([
    8000, 0, 0, 0, 0, 0, 12_000, 0, 0, 0, 0, 0,
  ]);
  expect(
    statisticsOf(walks, "all", +new Date(2026, 3, 1)).parts.map((part) => part.totals.ascent),
  ).toEqual([900, 800]);
});

test("the best one depends on the measure", () => {
  expect(bestOf(walks, "distance").id).toBe("summer");
  expect(bestOf(walks, "ascent").id).toBe("winter");
});
