import { describe, expect, it } from "vitest";
import { RECEPTION, receptionOn } from "../src/index.ts";

/** A line of 90 pixels of 100 m through the middle, from an antenna at its start. */
function along(heightAt: (column: number) => number) {
  const side = 96;
  const heights = Float32Array.from({ length: side * side }, (_, i) => heightAt(i % side));
  const levels = receptionOn({ heights, side, metres: 100 }, [[2.5, 48.5]], side);
  return (column: number) => levels[48 * side + column];
}
const [best, , worst] = RECEPTION.map(({ signal }) => signal);

describe("reception", () => {
  it("gets weaker with distance on open ground", () => {
    const signal = along(() => 0);
    expect(signal(10)).toBe(best);
    expect(signal(90)).toBeLessThan(best);
    expect(signal(90)).toBeGreaterThan(worst);
  });

  it("is lost behind a mountain, and comes back on the next summit", () => {
    const signal = along((column) => (column === 40 ? 800 : column > 80 ? 2000 : 0));
    expect(signal(39)).toBeGreaterThan(worst);
    expect(signal(45)).toBeLessThan(worst);
    expect(signal(81)).toBeGreaterThan(worst);
  });

  it("finds nothing without an antenna", () => {
    expect(Math.max(...receptionOn({ heights: new Float32Array(32 * 32), side: 32, metres: 100 }, [], 32))).toBeLessThan(worst);
  });
});
