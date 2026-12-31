import { TILE_SIZE } from "@hikairn/engine";
import type { GroundTile } from "@hikairn/engine/scene/source";
import { openMap } from "./paint.ts";
import { loadHeights } from "./relief.ts";

/**
 * The ground of a tile, as the scene asks for it. The sea is at 0: what was measured on it can be
 * as wrong as a hill.
 */
export async function loadGround(z: number, x: number, y: number): Promise<GroundTile | null> {
  const [relief, paint] = await Promise.all([loadHeights(z, x, y), openMap(z, x, y)]);
  if (!relief) return null;
  const sea = paint("water", (tags) => tags.class === "ocean", TILE_SIZE);
  const water =
    paint("water", ({ intermittent }) => !intermittent, TILE_SIZE) ??
    new Uint8Array(TILE_SIZE * TILE_SIZE);
  // A copy, as others read the same relief.
  const heights = relief.heights.slice();
  let { low, high } = relief;
  if (sea) {
    [low, high] = [Infinity, -Infinity];
    for (let i = 0; i < heights.length; i++) {
      const meters = (heights[i] *= 1 - sea[i] / 255);
      if (meters < low) low = meters;
      if (meters > high) high = meters;
    }
  }
  return { heights, low, high, water };
}
