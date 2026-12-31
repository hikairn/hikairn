import { expect, test, vi } from "vitest";
import { isIn, type Place } from "../src/index.ts";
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
  giveRelief({ tileManager } as Terrain, known);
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
