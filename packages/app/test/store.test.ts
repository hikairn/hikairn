import type { LonLat, Track } from "@hikairn/engine";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { State } from "../src/store.ts";

/** Stands in for the worker that rates: each test says what it answers. */
const rating = vi.hoisted(() => ({
  findLeg: vi.fn(),
  wayNear: vi.fn(async (point: unknown) => point),
}));
vi.mock("comlink", () => ({ wrap: () => rating }));

const kept = new Map<string, string>();
/** The app as it starts with some settings, as it wrote them. */
async function start(settings?: string) {
  kept.clear();
  if (settings) kept.set("hikairn", settings);
  vi.resetModules();
  return (await import("../src/store.ts")).useStore;
}
beforeEach(() => {
  const localStorage = {
    getItem: (key: string) => kept.get(key) ?? null,
    setItem: (key: string, value: string) => void kept.set(key, value),
    removeItem: (key: string) => void kept.delete(key),
  };
  vi.stubGlobal("window", { localStorage });
  vi.stubGlobal("Worker", class {});
});

const trackOf = (...points: LonLat[]): Track => {
  const same = (value: string) => value.repeat(points.length - 1);
  return {
    points: points.map(([lon, lat]) => [lon, lat, 1000]),
    grade: same("1"),
    left: same("0"),
    right: same("0"),
    mapped: same("0"),
    coarse: same("0"),
    visibility: same("1"),
    equipped: same("0"),
  };
};
const settled = () => new Promise((resolve) => setTimeout(resolve));

describe("the settings", () => {
  it("come back as they were left", async () => {
    const left = {
      basemap: "satellite",
      flat: false,
      painted: "reception",
      networks: { least: 3, operators: ["Orange"] },
      hidden: ["parking"],
      layer: "snow",
      steep: true,
      color: "exposure",
      range: { grade: [2, 4], exposure: [0, 2], distance: [0, 20_000], duration: [0, 6] },
      units: "imperial",
      weight: 80,
      pace: 3.5,
      away: null,
      offersApp: false,
      knowsRecording: true,
      list: "saved",
    } satisfies Partial<State>;
    (await start()).setState(left as Partial<State>);
    expect((await start(kept.get("hikairn"))).getState()).toMatchObject(left);
  });

  it("of an older version leave nothing without a value", async () => {
    const { USUAL } = await import("../src/limits.ts");
    // As version 0.4 wrote them, when hikes were chosen by two scales.
    const state = {
      basemap: "satellite",
      flat: true,
      reception: true,
      colour: "exposure",
      range: { grade: [1, 3], exposure: [0, 3] },
      list: null,
      weight: 70,
    };
    const { range, painted, hidden, color } = (
      await start(JSON.stringify({ state, version: 0 }))
    ).getState();
    expect(range).toEqual(USUAL);
    expect([null, "reception"]).toContain(painted);
    expect(hidden).toEqual(["webcam"]);
    expect(["grade", "exposure"]).toContain(color);
  });
});

it("leaves out a late answer for a route whose stops have changed since", async () => {
  const store = await start();
  const slow = Promise.withResolvers<object>();
  const legs = (...[fromLon, fromLat, toLon, toLat]: number[]) => ({
    status: "found",
    track: trackOf([fromLon, fromLat], [toLon, toLat]),
  });
  rating.findLeg
    .mockImplementationOnce(() => slow.promise)
    .mockImplementation(async (...ends: number[]) => legs(...ends));
  const [a, b, c]: LonLat[] = [
    [6, 45],
    [6.1, 45],
    [6.2, 45],
  ];
  store.getState().setStops([a, b]);
  store.getState().setStops([a, c]);
  await settled();
  slow.resolve(legs(...a, ...b));
  await settled();
  expect(store.getState().route).toMatchObject({ stops: [a, c], track: trackOf(a, c) });
  store.getState().undo();
  await settled();
  expect(store.getState().route).toMatchObject({ stops: [a, b], track: trackOf(a, b) });
});
