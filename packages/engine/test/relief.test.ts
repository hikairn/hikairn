import { expect, test } from "vitest";
import { fromTile, Relief, TILE_SIZE } from "../src/index.ts";

const ZOOM = 12;
const HOME = { x: 2130, y: 1460 };
/** A slope that goes up to the east, the same in each tile. */
const slope = Float32Array.from({ length: TILE_SIZE ** 2 }, (_, i) => 1000 + (i % TILE_SIZE));
const at = (x: number) => fromTile([HOME.x + x, HOME.y + 0.5], ZOOM);
const only = async (_: number, x: number, y: number) => (x === HOME.x && y === HOME.y ? slope : null);

test("the edge of the only tile that is known is repeated, rather than fall to the sea", async () => {
  const known = await new Relief(only, ZOOM, HOME).near([at(0.5)], 150);
  expect(known.elevation(at(0.5))).toBeCloseTo(1255.5, 0);
  expect(known.elevation(at(1.2))).toBeCloseTo(1511, 0);
  expect(known.elevation(at(-0.2))).toBeCloseTo(1000, 0);
  expect((await new Relief(only, ZOOM).near([at(0.5)], 150)).elevation(at(1.2))).toBe(0);
});
