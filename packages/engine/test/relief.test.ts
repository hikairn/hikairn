import { expect, test } from "vitest";
import { fromTile, Relief, TILE_SIZE } from "../src/index.ts";
import { Tiles } from "../src/scene/Tiles.ts";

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

test("a tile is made again once it can be finer, and stays until then", async () => {
  const place = { zoom: 3, x: 1, y: 2 };
  const freed: number[] = [];
  let detail = 10;
  const tiles = new Tiles<number>({ atOnce: 1, detail: () => detail, load: async () => detail, ready: () => {}, free: (value) => freed.push(value) });
  const look = async () => {
    tiles.want([place]);
    const shown = tiles.get(place);
    await new Promise((resolve) => setTimeout(resolve, 5));
    return [shown, tiles.get(place)];
  };
  expect(await look()).toEqual([undefined, 10]);
  detail = 12;
  expect(await look()).toEqual([10, 12]);
  detail = 11;
  expect(await look()).toEqual([12, 12]);
  expect(freed).toEqual([10]);
});

test("a tile that waits for its turn is left alone when nothing finer is there any more", async () => {
  const places = [1, 2].map((x) => ({ zoom: 3, x, y: 2 }));
  let detail = 1;
  const made: number[] = [];
  const tiles = new Tiles<number>({ atOnce: 1, detail: () => detail, load: async ({ x }) => { made.push(x); detail = 0; return x; }, ready: () => {} });
  tiles.want(places);
  await new Promise((resolve) => setTimeout(resolve, 5));
  detail = 2;
  tiles.want(places);
  await new Promise((resolve) => setTimeout(resolve, 5));
  expect(made).toEqual([1, 2, 1]);
  expect(tiles.inView).toEqual([1, 2]);
});
