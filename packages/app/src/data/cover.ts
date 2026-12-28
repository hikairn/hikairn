import { TILE_SIZE } from "@rando/engine";
import { HEIGHT_STEPS } from "@rando/scene/source";
import { chance } from "./chance.ts";
import { openMap, type Paint } from "./paint.ts";
import { loadHeights } from "./relief.ts";
import { loadColours, plantsIn } from "./soil.ts";

/** Average height of the trees that nobody measured, in metres. */
const USUAL_TREE = 15;

const WATER = [{ layer: "water", wanted: ({ intermittent }) => !intermittent, colour: "#f00" }] satisfies Paint[];
const BUILDINGS = [{ layer: "building", wanted: () => true, colour: "#fff" }] satisfies Paint[];
const SEA = [{ layer: "water", wanted: (tags) => tags.class === "ocean", colour: "#fff" }] satisfies Paint[];

/** Whether plants are a wood, darker than any meadow. */
const isWood = (green: number) => green < 85;

/** Heights of a tile in metres, or `null` where the relief is not that fine. The sea is at 0: what was measured on it can be as wrong as a hill. */
export async function loadGround(z: number, x: number, y: number) {
  const [heights, paint] = await Promise.all([loadHeights(z, x, y), openMap(z, x, y)]);
  const sea = heights && paint(SEA, TILE_SIZE);
  return heights && heights.map(sea ? (height, i) => height * (1 - sea[i * 4] / 255) : (height) => height);
}

/** What is over the ground of a tile, as the scene asks for it. The heights of trees are `null` where nobody measured them. */
export async function loadCover(z: number, x: number, y: number, trees: Uint8Array | null) {
  const [paint, colours] = await Promise.all([openMap(z, x, y), loadColours(z, x, y)]);
  const [water, buildings] = [WATER, BUILDINGS].map((paints) => paint(paints, TILE_SIZE));
  const pixels = new Uint8Array(TILE_SIZE ** 2 * 2);
  for (let i = 0; i < TILE_SIZE ** 2; i++) {
    const wet = water?.[i * 4] ?? 0;
    const built = buildings?.[i * 4] ?? 0;
    const [red, green, blue] = colours ? colours.subarray(i * 3, i * 3 + 3) : [0, 0, 0];
    // Seen from space, a shadow on snow or on rock looks like a tree, but nothing is green there.
    const height = plantsIn(red, green, blue) < 0.3 ? 0 : trees ? trees[i] : isWood(green) ? USUAL_TREE * (0.6 + 0.8 * chance(i)) : 0;
    pixels[2 * i] = 128 + (wet >> 1);
    pixels[2 * i + 1] = Math.min(height * HEIGHT_STEPS * (1 - Math.max(wet, built) / 255), 255);
  }
  return pixels;
}
