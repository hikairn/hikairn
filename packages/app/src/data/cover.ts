import { TILE_SIZE } from "@rando/engine";
import { COVER_SIZE, HEIGHT_STEPS } from "@rando/scene/source";
import { openMap, type Paint } from "./paint.ts";
import { loadHeights } from "./relief.ts";
import { loadKinds } from "./soil.ts";

/** Average height of the trees that nobody measured, in metres. */
const USUAL_TREE = 15;

const WATER = [{ layer: "water", wanted: ({ intermittent }) => !intermittent, colour: "#f00" }] satisfies Paint[];
const BUILDINGS = [{ layer: "building", wanted: () => true, colour: "#fff" }] satisfies Paint[];
const SEA = [{ layer: "water", wanted: (tags) => tags.class === "ocean", colour: "#fff" }] satisfies Paint[];

/** The same number for the same pixel, from 0 to 1. */
const chance = (i: number) => (Math.imul(i + 1, 2_654_435_761) >>> 16) / 65_536;

/** Heights of a tile in metres, or `null` where the relief is not that fine. The sea is at 0: what was measured on it can be as wrong as a hill. */
export async function loadGround(z: number, x: number, y: number) {
  const [heights, paint] = await Promise.all([loadHeights(z, x, y), openMap(z, x, y)]);
  const sea = heights && paint(SEA, TILE_SIZE);
  return heights && heights.map(sea ? (height, i) => height * (1 - sea[i * 4] / 255) : (height) => height);
}

/** Pixels of a tile that hold water in red and the height of trees in green. The heights of trees are `null` where nobody measured them. */
export async function loadCover(z: number, x: number, y: number, trees: Uint8Array | null) {
  const [paint, kindAt] = await Promise.all([openMap(z, x, y), loadKinds(z, x, y)]);
  const [water, buildings] = [WATER, BUILDINGS].map((paints) => paint(paints, COVER_SIZE));
  const pixels = new Uint8Array(COVER_SIZE ** 2 * 4);
  for (let i = 0; i < COVER_SIZE ** 2; i++) {
    const [wet, built] = [water, buildings].map((painted) => painted?.[i * 4] ?? 0);
    const kind = kindAt(i % COVER_SIZE, Math.floor(i / COVER_SIZE));
    // Seen from space, a shadow on snow or on rock looks like a tree, and so does a roof.
    const height = !kind.trees ? 0 : trees ? trees[i] : kind.wooded ? USUAL_TREE * (0.6 + 0.8 * chance(i)) : 0;
    pixels.set([wet, Math.min(height * HEIGHT_STEPS * (1 - Math.max(wet, built) / 255), 255), 0, 255], i * 4);
  }
  return pixels;
}
