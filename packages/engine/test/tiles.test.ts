import PQueue from "p-queue";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { hold, letIn } from "../src/scene/pacing.ts";
import { Tiles } from "../src/scene/Tiles.ts";

beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const seconds = (count: number) => vi.advanceTimersByTimeAsync(count * 1000);

test("a tile that fails holds none of the others back, and comes once its server answers", async () => {
  let down = true;
  const asked: number[] = [];
  const load = async ({ x }: { x: number }) => {
    asked.push(x);
    if (x === 1 && down) throw new Error("down");
    return x;
  };
  const tiles = new Tiles<number>({ turn: new PQueue({ concurrency: 1 }), load, ready: () => {} });
  tiles.want([1, 2, 3].map((x) => ({ zoom: 3, x, y: 2 })));
  await seconds(0);
  expect(tiles.inView).toEqual([2, 3]);
  expect([tiles.failing, tiles.waiting]).toEqual([true, false]);
  down = false;
  await seconds(60);
  expect(tiles.inView).toEqual([1, 2, 3]);
  expect(tiles.failing).toBe(false);
  expect(asked).toEqual([1, 2, 3, 1]);
});

test("tiles that already wait change places when the view does", async () => {
  const asked: number[] = [];
  const tiles = new Tiles<number>({
    turn: new PQueue({ concurrency: 1 }),
    load: async ({ x }) => {
      asked.push(x);
      return x;
    },
    ready: () => {},
  });
  const look = (...columns: number[]) => tiles.want(columns.map((x) => ({ zoom: 3, x, y: 2 })));
  look(1, 2, 3, 4, 5);
  look(5, 4, 2, 1);
  look(4, 2, 5, 1);
  await seconds(0);
  expect(asked).toEqual([1, 4, 2, 5]);
});

test("a tile is made again once it can be finer, and stays until then", async () => {
  const place = { zoom: 3, x: 1, y: 2 };
  const freed: number[] = [];
  let detail = 10;
  const tiles = new Tiles<number>({
    turn: new PQueue({ concurrency: 1 }),
    detail: () => detail,
    load: async () => detail,
    ready: () => {},
    free: (value) => freed.push(value),
  });
  const look = async () => {
    tiles.want([place]);
    const shown = tiles.get(place);
    await seconds(0);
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
  const tiles = new Tiles<number>({
    turn: new PQueue({ concurrency: 1 }),
    detail: () => detail,
    load: async ({ x }) => {
      made.push(x);
      detail = 0;
      return x;
    },
    ready: () => {},
  });
  tiles.want(places);
  await seconds(0);
  detail = 2;
  tiles.want(places);
  await seconds(0);
  expect(made).toEqual([1, 2, 1]);
  expect(tiles.inView).toEqual([1, 2]);
});

test("what comes for the map is let in little by little, the ground first", async () => {
  const [trails, ground] = (["rated", "ground"] as const).map(
    (turn) => new Tiles<number>({ turn, load: async ({ x }) => x, ready: () => {} }),
  );
  const places = [1, 2].map((x) => ({ zoom: 4, x, y: 2 }));
  trails.want(places);
  ground.want(places);
  await seconds(0);
  expect([ground.inView, trails.inView]).toEqual([[], []]);
  const picture = async (share: number) => {
    const more = letIn((asked) => Math.min(asked, share));
    await seconds(0);
    return [ground.inView, trails.inView, more];
  };
  expect(await picture(0)).toEqual([[], [], true]);
  expect(await picture(3)).toEqual([[1, 2], [1], true]);
  expect(await picture(3)).toEqual([[1, 2], [1, 2], false]);
});

test("the ground goes before the trails, even when it is asked for later", async () => {
  const made: string[] = [];
  const create = (turn: "ground" | "rated") =>
    new Tiles<string>({
      turn,
      load: async ({ x }) => {
        made.push(turn + x);
        return turn;
      },
      ready: () => {},
    });
  const places = Array.from({ length: 8 }, (_, x) => ({ zoom: 5, x, y: 2 }));
  create("rated").want(places);
  create("ground").want(places.slice(0, 2));
  await seconds(0);
  expect(made.slice(6)).toEqual(["ground0", "ground1", "rated6", "rated7"]);
});

test("while a hand moves the map, only what nothing stands in for is loaded, and the rest comes after", async () => {
  const asked: string[] = [];
  const tiles = new Tiles<string>({
    turn: new PQueue({ concurrency: 6 }),
    widest: 1,
    ready: () => {},
    load: async ({ zoom, x }) => {
      asked.push(`${zoom}/${x}`);
      return `${zoom}/${x}`;
    },
  });
  tiles.want([{ zoom: 3, x: 0, y: 0 }]);
  await seconds(0);
  expect(asked).toEqual(["3/0", "1/0"]);
  hold(true);
  tiles.want([
    { zoom: 3, x: 1, y: 0 },
    { zoom: 3, x: 4, y: 0 },
  ]);
  await seconds(0);
  expect(asked.slice(2)).toEqual(["3/4", "1/1"]);
  expect(tiles.holding({ zoom: 3, x: 1, y: 0 })?.value).toBe("1/0");
  hold(false);
  await seconds(0);
  expect(asked.slice(4)).toEqual(["3/1"]);
});

test("the widest tiles are kept around the whole view, whatever else is needed", () => {
  const asked: string[] = [];
  const tiles = new Tiles<number>({
    turn: new PQueue({ concurrency: 6 }),
    widest: 2,
    load: async ({ zoom, x }) => {
      asked.push(`${zoom}/${x}`);
      return 1;
    },
    ready: () => {},
  });
  const view = [
    { zoom: 2, x: 0, y: 0 },
    { zoom: 3, x: 6, y: 0 },
  ];
  tiles.want([], view);
  expect(asked).toEqual(["2/0", "2/3"]);
});
