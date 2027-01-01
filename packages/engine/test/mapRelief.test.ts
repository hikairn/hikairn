import { LngLat } from "maplibre-gl";
import { expect, test, vi } from "vitest";
import { isIn, type Place, tileAt } from "../src/index.ts";
import type { Known, Terrain } from "../src/scene/MapRelief.ts";
import type { Placed } from "../src/scene/Pieces.ts";

// The room kept for the ground depends on the screen.
vi.stubGlobal("screen", { width: 1280, height: 800 });
const { giveRelief } = await import("../src/scene/MapRelief.ts");

const wide: Place = { zoom: 11, x: 1064, y: 730 };
const fine: Place = { zoom: 12, x: 2128, y: 1460 };
const pieces = [
  { ...fine, low: 1000, high: 1200 },
  { ...wide, low: 500, high: 2000 },
] as Placed[];

/** What MapLibre is told of the fine tile while the scene draws some tiles. */
function toldWhile(tiles: Place[]) {
  const known: Known = {
    ready: true,
    tiles,
    range: [0, 4000],
    under: (tile) => pieces.find((piece) => isIn(tile, piece)),
    awaits: () => false,
  };
  const tileManager = {} as Terrain["tileManager"];
  giveRelief({ tileManager, getElevationForLngLat: () => 0 } as unknown as Terrain, known);
  const { dem } = tileManager.getSourceTile(
    { canonical: { z: fine.zoom, x: fine.x, y: fine.y }, wrap: 0 } as Parameters<
      Terrain["getTerrainData"]
    >[0],
    true,
  )!;
  return dem!;
}

test("the range of a tile stays the same whatever is drawn, so that the map can rest", () => {
  for (const drawn of [[], [wide], [fine]])
    expect(toldWhile(drawn)).toMatchObject({ min: 1000, max: 1200 });
});

test("past the end of flat maps, the camera is told the height of the ground at that end", () => {
  const height = vi.fn<Terrain["getElevationForLngLat"]>(() => 1200);
  const terrain = { tileManager: {}, getElevationForLngLat: height } as unknown as Terrain;
  giveRelief(terrain, {} as Known);
  for (const lat of [46, 88, -90]) terrain.getElevationForLngLat(new LngLat(8, lat), 10);
  const [near, ...beyond] = height.mock.calls.map(([{ lat }]) => lat);
  expect(near).toBe(46);
  for (const lat of beyond) expect(tileAt([8, lat], 14).y).toBe(lat > 0 ? 0 : 2 ** 14 - 1);
});
