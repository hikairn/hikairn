import type { Map as MapLibre } from "maplibre-gl";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { keepDetail } from "../src/map/maplibre/detail.ts";
import { askAgain } from "../src/map/maplibre/tiles.ts";

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

test("the relief that the scene gives keeps MapLibre waiting for nothing, so that it can rest", () => {
  const load = vi.fn();
  // Its source of relief, which never gets any.
  const source = { update: load, loaded: () => false };
  const pieces = { tileManager: source, tileSize: 256, _tiles: {}, update: () => {} };
  keepDetail({
    getSource: () => undefined,
    painter: { renderToTexture: {} },
    terrain: { tileManager: pieces, qualityFactor: 2 },
  } as unknown as MapLibre);
  source.update();
  expect(load).not.toHaveBeenCalled();
  expect(source.loaded()).toBe(true);
});

test("a tile of the map that failed is asked again as long as it is in view", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  const source = { type: "vector" };
  const [seen, left] = ["seen", "left"].map((key) => ({ state: "errored", tileID: { key } }));
  const reload = vi.fn();
  const manager = {
    getSource: () => source,
    getTile: ({ key }: { key: string }) => (key === "seen" ? seen : undefined),
    _reloadTile: reload,
  };
  const on = vi.fn<(type: string, listener: (event: object) => void) => void>();
  askAgain({
    on,
    getSource: () => source,
    style: { tileManagers: { map: manager } },
  } as unknown as MapLibre);
  const [[, fail]] = on.mock.calls;
  for (const tile of [seen, left]) fail({ error: new Error("down"), sourceId: "map", tile });
  await vi.advanceTimersByTimeAsync(0);
  expect(reload).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(60_000);
  expect(reload.mock.calls.map(([key]) => key)).toEqual(["seen"]);
});
