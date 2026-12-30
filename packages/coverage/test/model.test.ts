import { expect, it } from "vitest";
import { chanceAt, SCALE } from "../src/model.ts";

it("tells the chances that are written under the colors, and those in between", () => {
  for (const { at, chance } of SCALE.slice(1)) expect(chanceAt(at)).toBeCloseTo(chance);
  expect(chanceAt(SCALE[1].at / 2)).toBeCloseTo((SCALE[0].chance + SCALE[1].chance) / 2);
  expect(chanceAt(0)).toBeNull();
});
