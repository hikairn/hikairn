import { TILE_SIZE } from "@hikairn/engine";
import type { GroundTile } from "@hikairn/engine/scene/source";
import { pixels } from "@hikairn/pixels";
import { openMap, type Paint } from "./paint.ts";
import { loadHeights } from "./relief.ts";

const WATER = [{ layer: "water", wanted: ({ intermittent }) => !intermittent, colour: "#fff" }] satisfies Paint[];
const SEA = [{ layer: "water", wanted: (tags) => tags.class === "ocean", colour: "#fff" }] satisfies Paint[];

/** The ground of a tile, as the scene asks for it. The sea is at 0: what was measured on it can be as wrong as a hill. */
export async function loadGround(z: number, x: number, y: number): Promise<GroundTile | null> {
  const [relief, paint, { readRed }] = await Promise.all([loadHeights(z, x, y), openMap(z, x, y), pixels]);
  if (!relief) return null;
  const [sea, wet] = [SEA, WATER].map((paints) => paint(paints, TILE_SIZE));
  // A copy, as others read the same relief.
  const heights = relief.heights.slice();
  let { low, high } = relief;
  if (sea) {
    [low, high] = [Infinity, -Infinity];
    for (let i = 0; i < heights.length; i++) {
      const metres = heights[i] *= 1 - sea[4 * i] / 255;
      if (metres < low) low = metres;
      if (metres > high) high = metres;
    }
  }
  return { heights, low, high, water: wet ? readRed(wet) : new Uint8Array(TILE_SIZE * TILE_SIZE) };
}
