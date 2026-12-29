import CheapRuler from "cheap-ruler";
import { describe, expect, it } from "vitest";
import { countFar, FAR, type Fix, isStep, type LonLat, progressOf } from "../src/index.ts";

const ruler = new CheapRuler(45, "meters");
const at = (east: number, north: number): LonLat => ruler.offset([6, 45], east, north) as LonLat;
const fix = (east: number, north: number, accuracy = 8, time = 0): Fix => ({ at: at(east, north), accuracy, time });

describe("recording", () => {
  it("keeps real moves, and neither vague positions nor those of someone who stands still", () => {
    expect(isStep(undefined, fix(0, 0))).toBe(true);
    expect(isStep(fix(0, 0), fix(10, 0))).toBe(true);
    expect(isStep(fix(0, 0), fix(3, 0))).toBe(false);
    expect(isStep(fix(0, 0), fix(12, 0, 30))).toBe(false);
    expect(isStep(undefined, fix(0, 0, 80))).toBe(false);
  });

  it("does not count the way or the time of pauses", () => {
    const { distance, seconds } = progressOf([[fix(0, 0, 8, 0), fix(0, 100, 8, 60_000)], [fix(500, 100, 8, 600_000), fix(500, 150, 8, 630_000)]]);
    expect(distance).toBeCloseTo(150, 0);
    expect(seconds).toBe(90);
  });
});

describe("following a route", () => {
  const line = [at(0, 0), at(0, 1000)];
  const count = (fixes: Fix[]) => fixes.reduce((far, one) => countFar(line, one, far), 0);

  it("warns once one is surely away for a while", () => {
    expect(count([fix(80, 100), fix(90, 110), fix(100, 120)])).toBe(FAR);
  });
  it("does not warn for a single wrong position, nor for one that may still be on the route", () => {
    expect(count([fix(200, 100), fix(5, 110), fix(200, 120)])).toBeLessThan(FAR);
    expect(count([fix(60, 100, 40), fix(60, 110, 40), fix(60, 120, 40), fix(60, 130, 40)])).toBe(0);
  });
});
