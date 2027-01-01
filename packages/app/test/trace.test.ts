import { lengthOf, type Track } from "@hikairn/engine";
import type { Point } from "gpx-codec";
import { expect, test } from "vitest";
import { cut, hoursOf, linesOf, pack, partsOf, unpack } from "../src/data/trace.ts";

const START = Date.UTC(2026, 6, 14, 6);
/** A walk to the north, with a point every 10 seconds and about 11 m. */
const walk = (size: number, first = 0): Point[] =>
  Array.from({ length: size }, (_, i) => ({
    lat: 46 + (first + i) * 1e-4,
    lon: 8,
    ele: 1000 + first + i,
    time: START + (first + i) * 10_000,
  }));
const whole = [walk(101)];
const lengthIn = (parts: Point[][]) => lengthOf(linesOf(parts).flat());

test("a cut keeps what is between both ends, even between two points", () => {
  const parts = cut(whole, 0.255, 0.75);
  expect(lengthIn(parts)).toBeCloseTo(0.495 * lengthIn(whole), 3);
  const [first, last] = [parts[0][0], parts[0].at(-1)!];
  expect(first.lat).toBeCloseTo(46.00255, 7);
  expect(first.ele).toBeCloseTo(1025.5, 3);
  expect(first.time! - START).toBeCloseTo(255_000, 0);
  expect(last.time! - START).toBeCloseTo(750_000, 0);
  expect(hoursOf(parts)).toBeCloseTo(495 / 3600, 5);
});

test("nothing changes when both ends stay", () => expect(cut(whole, 0, 1)).toEqual(whole));

test("a cut between two far points still has two ends", () => {
  const far = [[walk(1)[0], walk(1, 500)[0]]];
  expect(cut(far, 0.4, 0.6)[0]).toHaveLength(2);
});

test("parts that are cut away are gone, and the others stay apart", () => {
  const parts = [walk(20), walk(20, 40), walk(21, 80)];
  expect(cut(parts, 0.35, 1).map((part) => part.length)).toEqual([20, 21]);
  // Of a part that is cut, one more point is made at the end.
  expect(cut(parts, 0, 0.505).map((part) => part.length)).toEqual([20, 12]);
});

test("pauses do not count in the hours, and hours are not told without times", () => {
  expect(hoursOf([walk(19), walk(19, 100)])).toBeCloseTo(0.1, 9);
  expect(hoursOf([walk(19), [{ lat: 46, lon: 8 }]])).toBeUndefined();
});

test("a trace comes back with its parts and its times", () => {
  const parts = [walk(20), walk(5, 60)];
  const back = unpack(pack(parts));
  expect(back.map((part) => part.length)).toEqual([20, 5]);
  expect(back[1][4].time).toBe(START + 640_000);
});

test("what was recorded is exported as it was, and the rest with the heights of the relief", () => {
  const track = { points: [[8, 46, 1200]] } as unknown as Track;
  const walked = [walk(20), walk(5, 60)];
  const parts = partsOf(track, pack(walked));
  expect(parts.map(({ length }) => length)).toEqual([20, 5]);
  expect(parts[1][0].time).toBe(walked[1][0].time);
  const flat = pack([[{ lat: 46, lon: 8 }]]);
  for (const trace of [undefined, flat])
    expect(partsOf(track, trace)).toEqual([[{ lat: 46, lon: 8, ele: 1200 }]]);
});
