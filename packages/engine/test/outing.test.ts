import CheapRuler from "cheap-ruler";
import { describe, expect, it } from "vitest";
import {
  FAR,
  type Fix,
  isStep,
  type LonLat,
  progressOf,
  stray,
  type Straying,
} from "../src/index.ts";

const ruler = new CheapRuler(45, "meters");
const at = (east: number, north: number): LonLat => ruler.offset([6, 45], east, north) as LonLat;
const fix = (east: number, north: number, accuracy = 8, time = 0): Fix => ({
  at: at(east, north),
  accuracy,
  time,
});

describe("recording", () => {
  it("keeps real moves, and neither vague positions nor those of someone who stands still", () => {
    expect(isStep(undefined, fix(0, 0))).toBe(true);
    expect(isStep(fix(0, 0), fix(10, 0))).toBe(true);
    expect(isStep(fix(0, 0), fix(3, 0))).toBe(false);
    expect(isStep(fix(0, 0), fix(12, 0, 30))).toBe(false);
    expect(isStep(undefined, fix(0, 0, 80))).toBe(false);
  });

  it("does not count the way or the time of pauses", () => {
    const { distance, seconds } = progressOf([
      [fix(0, 0, 8, 0), fix(0, 100, 8, 60_000)],
      [fix(500, 100, 8, 600_000), fix(500, 150, 8, 630_000)],
    ]);
    expect(distance).toBeCloseTo(150, 0);
    expect(seconds).toBe(90);
  });
});

describe("following a route", () => {
  const line = [at(0, 0), at(0, 1000)];
  /** Warnings given along some positions. */
  const count = (fixes: Fix[], away = 40) => {
    let straying: Straying | undefined;
    return fixes.filter((one) => (straying = stray(line, one, away, straying)).warns).length;
  };
  const beside = (east: number, times = FAR) =>
    Array.from({ length: times }, (_, i) => fix(east, 100 + 10 * i));

  it("warns once, then each time that the distance doubles", () => {
    expect(count(beside(70, 3 * FAR))).toBe(1);
    expect(count([...beside(70), ...beside(100), ...beside(200)])).toBe(3);
    expect(count([...beside(70), ...beside(5, 1), ...beside(70)])).toBe(2);
  });

  it("takes several positions, that are surely too far", () => {
    expect(count([...beside(200, FAR - 1), ...beside(5, 1), ...beside(200, FAR - 1)])).toBe(0);
    expect(count(beside(45))).toBe(0);
    expect(count(beside(70), 100)).toBe(0);
  });
});
