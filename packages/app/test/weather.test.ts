import { expect, it } from "vitest";
import { deepest } from "../src/data/weather.ts";

it("keeps the deepest snow, and never takes what is missing for none", () => {
  expect(deepest(0, 0.32)).toBe(0.32);
  expect(deepest(0.4, 0.1)).toBe(0.4);
  expect(deepest(null, 0.2)).toBe(0.2);
  expect(deepest(0.2, 10)).toBe(0.2);
  expect(deepest(null, 10)).toBeNull();
  expect(deepest(null, null)).toBeNull();
});
