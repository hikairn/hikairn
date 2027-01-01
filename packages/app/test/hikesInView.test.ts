import { expect, test, vi } from "vitest";

/**
 * Stands in for the worker that asks the service of marked hikes, and counts what it is asked at
 * the same time.
 */
const service = vi.hoisted(() => {
  const asked: string[] = [];
  let [now, most] = [0, 0];
  const answer =
    (name: string, value: unknown) =>
    async (...args: number[]) => {
      asked.push([name, ...args].join("/"));
      most = Math.max(most, ++now);
      await new Promise((resolve) => setTimeout(resolve, 1));
      now--;
      return value;
    };
  return {
    asked,
    most: () => most,
    api: {
      listHikes: answer("tile", []),
      rateHike: answer("rate", null),
      sketchHike: answer("sketch", null),
    },
  };
});
vi.mock("comlink", () => ({ wrap: () => service.api }));
vi.mock("../src/data/database.ts", () => ({ saved: { get: async () => undefined } }));
vi.stubGlobal("Worker", class {});
vi.stubGlobal("screen", { width: 1280, height: 800 });
vi.stubGlobal("window", {
  localStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
});

test("the volunteers who run the service of hikes are never asked more than six things at once, the hike that is opened first", async () => {
  const { lookAt } = await import("../src/map/hikesInView.ts");
  const { useStore } = await import("../src/store.ts");
  const { HIKE_TILES_ZOOM } = await import("../src/zooms.ts");
  const placesFrom = (first: number, count: number) =>
    Array.from({ length: count }, (_, i) => ({ zoom: HIKE_TILES_ZOOM, x: first + i, y: 1460 }));
  // Nobody looks at their list yet.
  lookAt(placesFrom(2100, 30));
  expect(service.asked).toHaveLength(0);
  useStore.setState({ list: "nearby" });
  const line: [number, number][] = [
    [6.2, 45.8],
    [6.3, 45.9],
  ];
  const opened = useStore
    .getState()
    .openHike({ id: 7, name: "Tour", lines: [{ points: line, bounds: [6.2, 45.8, 6.3, 45.9] }] });
  // The map moves on before most of its tiles had their turn.
  lookAt(placesFrom(2125, 10));
  await opened;
  await vi.waitFor(() => expect(useStore.getState().hikeTiles).toHaveLength(10));
  expect(service.most()).toBe(6);
  expect(service.asked.slice(6, 8).sort()).toEqual(["rate/7", "sketch/7"]);
  expect(service.asked).toHaveLength(6 + 2 + 10);

  useStore.setState({ list: null });
  expect(useStore.getState()).toMatchObject({ hikeTiles: [], hikes: null });
  // From far away too, where nothing is looked at.
  useStore.setState({ list: "nearby" });
  lookAt(placesFrom(2125, 10));
  await vi.waitFor(() => expect(useStore.getState().hikes).not.toBeNull());
  lookAt([]);
  useStore.setState({ list: null });
  expect(useStore.getState()).toMatchObject({ hikeTiles: [], hikes: null });
});
