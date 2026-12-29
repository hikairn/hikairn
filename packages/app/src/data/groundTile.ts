import { TILE_SIZE } from "@rando/engine";
import type { GroundTile } from "@rando/engine/scene/source";
import { openMap, type Paint } from "./paint.ts";
import { loadHeights } from "./relief.ts";

const WATER = [{ layer: "water", wanted: ({ intermittent }) => !intermittent, colour: "#fff" }] satisfies Paint[];
const SEA = [{ layer: "water", wanted: (tags) => tags.class === "ocean", colour: "#fff" }] satisfies Paint[];

/** The ground of a tile, as the scene asks for it. The sea is at 0: what was measured on it can be as wrong as a hill. */
export async function loadGround(z: number, x: number, y: number): Promise<GroundTile | null> {
  const [measured, paint] = await Promise.all([loadHeights(z, x, y), openMap(z, x, y)]);
  if (!measured) return null;
  const [sea, wet] = [SEA, WATER].map((paints) => paint(paints, TILE_SIZE));
  const heights = sea ? measured.map((height, i) => height * (1 - sea[i * 4] / 255)) : measured;
  let [low, high] = [Infinity, -Infinity];
  for (const height of heights) {
    low = Math.min(low, height);
    high = Math.max(high, height);
  }
  return { heights, low, high, water: Uint8Array.from(heights, (_, i) => wet?.[i * 4] ?? 0) };
}
