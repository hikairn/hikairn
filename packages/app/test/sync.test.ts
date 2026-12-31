import "fake-indexeddb/auto";
import { beforeEach, expect, test } from "vitest";
import { addMissing, gone, remove, saved } from "../src/data/database.ts";
import type { Saved } from "../src/data/saved.ts";
import { type Ask, sync } from "../src/data/sync.ts";
import { pack, unpack } from "../src/data/trace.ts";
import type { Written } from "../src/data/written.ts";

/** The server as the app knows it, for one person. */
function account() {
  const kept = new Map<string, { version: number; changed: number; hike: Written | null }>();
  let version = 0;
  const ask = (async (method, path, body: any) => {
    const id = decodeURIComponent(path.split("/")[2]?.split("?")[0] ?? "");
    if (method === "GET" && id) return kept.get(id);
    if (method === "GET")
      return [...kept]
        .map(([id, { version, changed, hike }]) => ({ id, version, changed, removed: !hike }))
        .filter((news) => news.version > Number(path.split("since=")[1]))
        .sort((a, b) => a.version - b.version);
    if ((kept.get(id)?.changed ?? -1) < body.changed)
      kept.set(id, { version: ++version, changed: body.changed, hike: body.hike ?? null });
    return {};
  }) as Ask;
  return { kept, ask };
}
const START = 1_784_000_000_000;
const hikeOf = (id: string, name = id): Saved => ({
  id,
  name,
  made: START,
  outing: true,
  stops: [],
  trace: pack([
    [
      { lat: 46.4, lon: 8.05, heart: 120 },
      { lat: 46.41, lon: 8.06 },
    ],
  ]),
  summary: { distance: 1, ascent: 2, descent: 3, grade: 2, estimated: false },
});
const beats = (trace: Saved["trace"]) => unpack(trace)[0][0].heart;
const names = async () => (await saved.toArray()).map(({ name }) => name).sort();
beforeEach(() => Promise.all([saved.clear(), gone.clear()]));

test("hikes go to the account, then to another device, without the heart rate", async () => {
  const { kept, ask } = account();
  await addMissing([hikeOf("a"), hikeOf("b")]);
  const version = await sync(ask, 0, false);
  expect(kept.size).toBe(2);
  expect(beats((await saved.get("a"))!.trace)).toBe(120);
  // Nothing is sent twice.
  const before = kept.get("a")!.version;
  expect(await sync(ask, version, false)).toBe(version);
  expect(kept.get("a")!.version).toBe(before);

  await saved.clear();
  await sync(ask, 0, false);
  expect(await names()).toEqual(["a", "b"]);
  expect(beats((await saved.get("a"))!.trace)).toBeUndefined();
});

test("the heart rate goes with the hike of someone who agreed", async () => {
  const { ask } = account();
  await saved.add(hikeOf("a"));
  await sync(ask, 0, true);
  await saved.clear();
  await sync(ask, 0, true);
  expect(beats((await saved.get("a"))!.trace)).toBe(120);
});

test("a hike renamed elsewhere takes its name and keeps the heart rate that is only here", async () => {
  const { kept, ask } = account();
  await saved.add(hikeOf("a"));
  const version = await sync(ask, 0, false);
  const { changed, hike } = kept.get("a")!;
  await ask("PUT", "/hikes/a", { changed: changed + 5, hike: { ...hike!, name: "Lac" } });
  await sync(ask, version, false);
  expect(await names()).toEqual(["Lac"]);
  expect(beats((await saved.get("a"))!.trace)).toBe(120);
});

test("a change made here is sent, and wins over an older one", async () => {
  const { kept, ask } = account();
  await saved.add(hikeOf("a"));
  const version = await sync(ask, 0, false);
  await new Promise((done) => setTimeout(done, 5));
  await saved.update("a", { name: "Here" });
  await sync(ask, version, false);
  expect(kept.get("a")!.hike!.name).toBe("Here");
  expect(await names()).toEqual(["Here"]);
});

test("a hike that is removed goes from the account and from the other devices", async () => {
  const { kept, ask } = account();
  await addMissing([hikeOf("a"), hikeOf("b")]);
  await sync(ask, 0, false);
  await new Promise((done) => setTimeout(done, 5));
  await remove("a");
  await sync(ask, 0, false);
  expect(kept.get("a")!.hike).toBeNull();
  expect(await gone.count()).toBe(0);
  // Another device still has it.
  await saved.put({ ...hikeOf("a"), changed: START, sent: true });
  await sync(ask, 0, false);
  expect(await names()).toEqual(["b"]);
});

test("what could not be sent stays to be sent", async () => {
  const { kept, ask } = account();
  await saved.add(hikeOf("a"));
  await remove("b");
  const offline = (async () => {
    throw new Error("offline");
  }) as Ask;
  await expect(sync(offline, 0, false)).rejects.toThrow("offline");
  expect(await gone.count()).toBe(1);
  await sync(ask, 0, false);
  expect(kept.get("a")!.hike!.name).toBe("a");
});
