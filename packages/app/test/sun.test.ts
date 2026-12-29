import { expect, test } from "vitest";
import { usualSun } from "../../engine/src/scene/sun.ts";

test("the usual sun lights mountains from the east and from the equator", () => {
  const [alps, cook] = [usualSun(46), usualSun(-43.6)];
  expect(alps.azimuth).toBeGreaterThan(90);
  expect(alps.azimuth).toBeLessThan(180);
  expect(cook.azimuth).toBeGreaterThan(0);
  expect(cook.azimuth).toBeLessThan(90);
});

test("the usual sun is as high in both hemispheres, and never sets", () => {
  expect(usualSun(-45).altitude).toBeCloseTo(usualSun(45).altitude);
  for (let latitude = -70; latitude <= 70; latitude += 10) expect(usualSun(latitude).altitude).toBeGreaterThan(20);
});
