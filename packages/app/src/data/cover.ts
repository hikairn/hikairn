import { fromTile, TILE_SIZE } from "@rando/engine";
import { COVER_SIZE, HEIGHT_STEPS } from "@rando/scene/source";
import { once } from "./fetch.ts";
import { openMap, type Paint } from "./paint.ts";
import { loadHeights } from "./relief.ts";
import { loadTrees } from "./trees.ts";

/** Average height of the trees that nobody measured, in metres. */
const USUAL_TREE = 15;

/** Heights of the last tiles, 1 MB each, as their trees are asked for later. */
const heightsOf = once(loadHeights, 16);

const landcover = (kind: string, colour: string): Paint => ({ layer: "landcover", wanted: (tags) => tags.class === kind, colour });
const COVERS = [{ layer: "water", wanted: ({ intermittent }) => !intermittent, colour: "#f00" }, landcover("wood", "#0f0"), landcover("ice", "#00f")] satisfies Paint[];
/** Where no tree stands. Seen from space, a shadow on snow or on rock looks like one, and so does a roof. */
const TREELESS = [landcover("rock", "#fff"), { layer: "building", wanted: () => true, colour: "#fff" }] satisfies Paint[];
const SEA = [{ layer: "water", wanted: (tags) => tags.class === "ocean", colour: "#fff" }] satisfies Paint[];

/** Altitude in metres above which no tree lives, whatever the climate: 4700 m up to 30 degrees from the equator, then lower towards the poles. */
const treeLine = (latitude: number) => 4700 - 110 * Math.max(Math.abs(latitude) - 30, 0);

/** The same number for the same pixel, from 0 to 1. */
const chance = (i: number) => (Math.imul(i + 1, 2_654_435_761) >>> 16) / 65_536;

/** Nothing at all, in opaque pixels. */
const bare = () => new Uint8Array(new Uint32Array(COVER_SIZE ** 2).fill(0xff000000).buffer);

/** Heights of a tile in metres, or `null` where the relief is not that fine. The sea is at 0: what was measured on it can be as wrong as a hill. */
export async function loadGround(z: number, x: number, y: number) {
  const [heights, paint] = await Promise.all([heightsOf(z, x, y), openMap(z, x, y)]);
  const sea = heights && paint(SEA, TILE_SIZE);
  return heights && heights.map(sea ? (height, i) => height * (1 - sea[i * 4] / 255) : (height) => height);
}

/** Pixels of a tile that hold water in red, the height of trees in green and glaciers in blue. Trees take longer to come, so they can be left out. */
export async function loadCover(z: number, x: number, y: number, withTrees: boolean) {
  const paint = await openMap(z, x, y);
  const pixels = paint(COVERS, COVER_SIZE) ?? bare();
  if (!withTrees) {
    for (let i = 1; i < pixels.length; i += 4) pixels[i] = 0;
    return pixels;
  }
  const [trees, relief] = await Promise.all([loadTrees(z, x, y, COVER_SIZE), heightsOf(z, x, y)]);
  const treeless = paint(TREELESS, COVER_SIZE);
  const step = TILE_SIZE / COVER_SIZE;
  for (let row = 0; row < COVER_SIZE; row++) {
    const highest = treeLine(fromTile([x, y + row / COVER_SIZE], z)[1]);
    for (let column = 0; column < COVER_SIZE; column++) {
      const i = row * COVER_SIZE + column;
      const [water, wood, ice] = pixels.subarray(i * 4, i * 4 + 3);
      const height = trees ? trees[i] : (wood / 255) * USUAL_TREE * (0.6 + 0.8 * chance(i));
      const lives = !relief || relief[(row * TILE_SIZE + column) * step] < highest;
      pixels[i * 4 + 1] = lives ? Math.min(height * HEIGHT_STEPS * (1 - Math.max(water, ice, treeless?.[i * 4] ?? 0) / 255), 255) : 0;
    }
  }
  return pixels;
}
