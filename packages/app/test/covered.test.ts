import type { EaseToOptions, Map as MapLibre } from "maplibre-gl";
import { expect, test, vi } from "vitest";
import { type Cells, clearance } from "../src/map/cells.ts";

vi.stubGlobal("screen", { width: 1280, height: 800 });
/** What the sheet takes, as the state tells it. */
let panelHeight = 0;
vi.mock("../src/store.ts", () => ({ useStore: { getState: () => ({ panelHeight }) } }));
vi.stubGlobal("innerHeight", 700);
const { holdMiddle } = await import("../src/map/maplibre/gestures.ts");

/** A box on the screen, from its left, top, right and bottom. */
const box = (left: number, top: number, right: number, bottom: number) => ({
  getBoundingClientRect: () => ({
    left,
    top,
    right,
    bottom,
    height: bottom - top,
  }),
});
const phone = {
  getContainer: () => ({
    ...box(0, 0, 400, 700),
    clientWidth: 400,
    clientHeight: 700,
  }),
};
/** The space left on a phone by a sheet with its top at some height. */
const under = (sheet?: number) => {
  panelHeight = 700 - (sheet ?? 700);
  return clearance(
    phone as unknown as MapLibre,
    {
      view: { current: box(10, 100, 340, 650) },
      panel: { current: sheet === undefined ? null : box(0, sheet, 400, 700) },
    } as unknown as Cells,
  );
};

test("a sheet counts for what it covers, and for its usual height when it covers everything", () => {
  expect(under()).toEqual({ top: 100, right: 60, bottom: 50, left: 10 });
  expect(under(600).bottom).toBe(100);
  expect(under(430).bottom).toBe(270);
  expect(under(100).bottom).toBe(0.45 * 700);
});

test("movements go by the middle of what is not covered, unless they tell a place of their own", () => {
  const [easeTo, flyTo] = [vi.fn(), vi.fn()];
  const cameraForScreenBox = vi.fn((point: number[]) => ({ center: point }));
  const camera = { easeTo, flyTo, cameraForScreenBox };
  const heard: Record<string, () => void> = {};
  const map = {
    ...phone,
    _camera: camera,
    getBearing: () => 0,
    isMoving: () => false,
    on: (name: string, hear: () => void) => (heard[name] = hear),
    easeTo: (options: EaseToOptions) => camera.easeTo(options),
  };
  let sheet: number | undefined = 430;
  holdMiddle(map as unknown as MapLibre, () => under(sheet));
  const offset = [-25, -85];
  camera.easeTo({ zoom: 12 });
  expect(easeTo.mock.lastCall![0]).toMatchObject({
    zoom: 12,
    center: [175, 265],
    offset,
  });
  camera.flyTo({ center: [8, 46] });
  expect(flyTo.mock.lastCall![0]).toEqual({ center: [8, 46], offset });
  for (const own of [{ offset: [0, 0] }, { around: [8, 46] }]) {
    camera.easeTo(own);
    expect(easeTo.mock.lastCall![0]).toEqual(own);
  }
  // What was in the middle stays there once the screen has turned.
  heard.moveend();
  sheet = undefined;
  heard.resize();
  expect(easeTo.mock.lastCall![0]).toMatchObject({ center: [175, 265], offset: [-25, 25] });
});
