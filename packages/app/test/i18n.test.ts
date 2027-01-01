import { expect, test } from "vitest";
import { formatter } from "../src/i18n.ts";

test("a length is never rounded to nothing, unless there is nothing", () => {
  const { length } = formatter("en", "metric");
  expect([0, 2, 44, 3700].map(length)).toEqual(["0 m", "10 m", "40 m", "3.7 km"]);
});
