import { describe, expect, it } from "vitest";
import { energyOf, hoursOf, paceOf, USUAL_PACE } from "../src/index.ts";

const way = { distance: 12_000, ascent: 900, descent: 900 };

describe("the effort of a walk", () => {
  it("follows the standard at the usual pace", () => {
    // 3 h on the flat, 4.8 h up and down.
    expect(hoursOf(way, USUAL_PACE)).toBeCloseTo(4.8 + 3 / 2);
    expect(hoursOf({ distance: 8000, ascent: 0, descent: 0 }, 4)).toBeCloseTo(2);
  });

  it("changes with the pace, up as on the flat", () => {
    expect(hoursOf(way, 2 * USUAL_PACE)).toBeCloseTo(hoursOf(way, USUAL_PACE) / 2);
  });

  it("finds the pace back from real walks", () => {
    const other = { distance: 6000, ascent: 200, descent: 150 };
    expect(paceOf([way, other].map((one) => ({ ...one, hours: hoursOf(one, 5.2) })))).toBeCloseTo(
      5.2,
    );
    expect(paceOf([])).toBeNull();
  });

  it("takes energy even for the time that a slow walk adds", () => {
    expect(energyOf({ ...way, hours: 8 }, 70)).toBeGreaterThan(energyOf({ ...way, hours: 5 }, 70));
    expect(energyOf({ ...way, hours: 5 }, 90) / energyOf({ ...way, hours: 5 }, 60)).toBeCloseTo(
      1.5,
    );
  });
});
