import { LngLat, type Map as MapLibre, Point } from "maplibre-gl";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { keepDetail } from "../src/map/maplibre/detail.ts";
import { askAgain } from "../src/map/maplibre/tiles.ts";

// The room kept for the ground depends on the screen.
vi.stubGlobal("screen", { width: 1280, height: 800 });
const { holdGround } = await import("../src/map/maplibre/gestures.ts");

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

test("a drag in high latitudes turns the Earth by as much as the ground under the finger", () => {
  /** How far MapLibre turns the Earth for a drag of 10 pixels, each of a hundredth of a degree. */
  const draggedWhen = (usual: number) => {
    const handlers = {
      _handleMapControls: ({ deltas }: { deltas: { panDelta?: Point } }) => ({
        center: new LngLat(deltas.panDelta ? usual : 0, 78),
      }),
      _computePreZoomAroundLoc: (_: object, { x }: Point) => new LngLat(x / 100, 78),
    };
    const camera = { _projectState: () => ({}) };
    holdGround({ _camera: camera, _handlerManager: handlers, terrain: {} } as unknown as MapLibre);
    const deltas = { panDelta: new Point(10, 0), around: new Point(50, 0) };
    return handlers._handleMapControls({ deltas }).center.lng;
  };
  expect(draggedWhen(-30)).toBeCloseTo(-0.1);
  expect(draggedWhen(-0.09)).toBe(-0.09);
});
