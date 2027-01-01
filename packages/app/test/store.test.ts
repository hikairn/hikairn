import "fake-indexeddb/auto";
import type { LonLat, Track } from "@hikairn/engine";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { State } from "../src/store.ts";

/** Stands in for the worker that rates: each test says what it answers. */
const rating = vi.hoisted(() => ({
  findLeg: vi.fn(),
  wayNear: vi.fn(async (point: unknown) => point),
  rateLine: vi.fn(),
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

describe("the panel", () => {
  it("shows what was opened last, over what it goes back to", async () => {
    const store = await start();
    const { openOf } = await import("../src/open.ts");
    const shown = () => openOf(store.getState());
    const { open, close, addStop } = store.getState();
    store.setState({ selection: { name: "A hike" } });
    open("ready");
    expect(shown()).toBe("ready");
    close();
    expect(shown()).toBe("result");
    for (const list of ["nearby", "saved", "account"] as const) {
      open("ready");
      open(list);
      expect(shown()).toBe(list);
    }
    open("ready");
    await addStop([7, 46]);
    expect(shown()).toBe("route");
    close();
    expect(shown()).toBeNull();
  });
});

describe("a walk", () => {
  const line: LonLat[] = [0, 1, 2, 3, 4].map((i) => [8.05 + i / 100, 46.4]);
  const times = line.map((_, i) => 1_784_000_000_000 + i * 3_600_000);
  async function open() {
    vi.stubGlobal("navigator", { storage: { persist: async () => true } });
    rating.rateLine.mockImplementation(async () => trackOf(...line));
    const store = await start();
    const { saved } = await import("../src/data/database.ts");
    const { pack } = await import("../src/data/trace.ts");
    await saved.clear();
    const trace = pack([line.map(([lon, lat], i) => ({ lat, lon, time: times[i] }))]);
    const summary = { distance: 1, ascent: 0, descent: 0, hours: 4, grade: 1, estimated: false };
    const walk = {
      id: "walk",
      name: "Walk",
      made: times[0],
      outing: true,
      stops: [],
      trace,
      summary,
    };
    return { store, saved, trace, walk };
  }
  const idsOf = async (saved: { toCollection: () => { primaryKeys: () => Promise<string[]> } }) =>
    (await saved.toCollection().primaryKeys()).sort();

  it("can be among the hikes to do too, and each goes without the other", async () => {
    const { store, saved, walk } = await open();
    await saved.add(walk);
    await store.getState().openSaved(walk);
    expect(store.getState().selection?.again).toBe(false);
    await store.getState().toggleSaved("Walk");
    expect(store.getState().selection?.again).toBe(true);
    expect(await idsOf(saved)).toEqual(["again-walk", "walk"]);
    expect((await saved.get("again-walk"))!.outing).toBeUndefined();
    await store.getState().toggleSaved("Walk");
    expect(await idsOf(saved)).toEqual(["walk"]);
    await store.getState().toggleSaved("Walk");
    await store.getState().eraseWalk();
    expect(store.getState().selection).toBeNull();
    expect(await idsOf(saved)).toEqual(["again-walk"]);
  });

  it("is cut with its hours", async () => {
    const { store, saved, walk } = await open();
    await saved.add(walk);
    await store.getState().openSaved(walk);
    const { distancesOf } = await import("@hikairn/engine");
    const distances = distancesOf(store.getState().selection!.track!);
    store.setState({ kept: [distances[1], distances[3]] });
    await store.getState().shorten();
    const { made, summary } = (await saved.get("walk"))!;
    expect(made / 1000).toBeCloseTo(times[1] / 1000, -1);
    expect(summary.hours).toBeCloseTo(2, 1);
  });

  it("from a file is cut before it is kept, and nothing is saved", async () => {
    const { store, saved, trace } = await open();
    await store.getState().openTrace("File", trace);
    store.setState({ kept: [0, 1000] });
    await store.getState().shorten();
    const { unpack } = await import("../src/data/trace.ts");
    expect(unpack(store.getState().selection!.trace!).flat()).toHaveLength(3);
    expect(store.getState().kept).toBeNull();
    expect(await idsOf(saved)).toEqual([]);
  });
});
