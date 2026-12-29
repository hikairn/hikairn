import { TILE_SIZE } from "@hikairn/engine";
import type { GroundTile } from "@hikairn/engine/scene/source";
import { pixels } from "@hikairn/pixels";
import { openMap, type Paint } from "./paint.ts";
import { loadColours } from "./relief.ts";

const WATER = [{ layer: "water", wanted: ({ intermittent }) => !intermittent, colour: "#fff" }] satisfies Paint[];
const SEA = [{ layer: "water", wanted: (tags) => tags.class === "ocean", colour: "#fff" }] satisfies Paint[];

/** The ground of a tile, as the scene asks for it. The sea is at 0: what was measured on it can be as wrong as a hill. */
export async function loadGround(z: number, x: number, y: number): Promise<GroundTile | null> {
  const [colours, paint, { readHeights, readRed }] = await Promise.all([loadColours(z, x, y), openMap(z, x, y), pixels]);
  if (!colours) return null;
  const [sea, wet] = [SEA, WATER].map((paints) => paint(paints, TILE_SIZE));
  return { ...readHeights(colours.data, sea), water: wet ? readRed(wet) : new Uint8Array(TILE_SIZE * TILE_SIZE) };
}
