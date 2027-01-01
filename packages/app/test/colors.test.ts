import { converter } from "culori/fn";
import { expect, test } from "vitest";
import { type Ground, SCALES, UNKNOWN_INK } from "../src/colors.ts";
import { palettes } from "../src/map/style/palettes.ts";

const channelsOf = (hex: string) =>
  [1, 3, 5, 7].map((i) => (i < hex.length ? parseInt(hex.slice(i, i + 2), 16) / 255 : 1));
const toOklab = converter("oklab");
/** What eyes see of a color laid on the ground of a map. */
function seen(ink: string, ground: Ground) {
  const [bare, color] = [channelsOf(palettes[ground].bare), channelsOf(ink)];
  const [r, g, b] = bare.map((part, i) => part + (color[i] - part) * color[3]);
  const { l, a, b: yellow } = toOklab({ mode: "rgb", r, g, b });
  return [l, a, yellow];
}

test("the scales of the weather change evenly for the eye, on each map", () => {
  for (const ground of ["light", "dark"] as const)
    for (const [name, scale] of Object.entries(SCALES)) {
      if (name === "slopes") continue;
      const places = scale(ground).map((ink) => seen(ink, ground));
      const steps = places
        .slice(1)
        .map((place, i) => Math.hypot(...place.map((part, axis) => part - places[i][axis])));
      expect(Math.max(...steps) / Math.min(...steps), `${name}, ${ground}`).toBeLessThan(2);
    }
});

test("slopes keep the colors that people know, whatever the map", () => {
  for (const ground of ["light", "dark", "satellite"] as const) {
    const inks = SCALES.slopes(ground);
    expect([inks[0], inks[6], inks[12], inks[18]].map((ink) => ink.slice(0, 7))).toEqual([
      "#ffe894",
      "#e6ab58",
      "#b8452c",
      "#641a18",
    ]);
  }
  expect(UNKNOWN_INK.slice(0, 7)).toBe("#7d858f");
});
