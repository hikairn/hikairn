import "fake-indexeddb/auto";
import { beforeEach, expect, test } from "vitest";
import { addMissing, gone, remove, saved } from "../src/data/database.ts";
import { type Me, type Preferences, syncPreferences } from "../src/data/preferences.ts";
import type { Saved } from "../src/data/saved.ts";
import { type Ask, Full, Refusal, release, sync } from "../src/data/sync.ts";
import { pack } from "../src/data/trace.ts";
import { type Written, write } from "../src/data/written.ts";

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
      { lat: 46.4, lon: 8.05 },
      { lat: 46.41, lon: 8.06 },
    ],
  ]),
  summary: { distance: 1, ascent: 2, descent: 3, grade: 2, estimated: false },
});
const names = async () => (await saved.toArray()).map(({ name }) => name).sort();
beforeEach(() => Promise.all([saved.clear(), gone.clear()]));

test("hikes go to the account, then to another device", async () => {
  const { kept, ask } = account();
  await addMissing([hikeOf("a"), hikeOf("b")]);
  const version = await sync(ask, "me", 0);
  expect(kept.size).toBe(2);
  // Nothing is sent twice.
  const before = kept.get("a")!.version;
  expect(await sync(ask, "me", version)).toBe(version);
  expect(kept.get("a")!.version).toBe(before);

  await saved.clear();
  await sync(ask, "me", 0);
  expect(await names()).toEqual(["a", "b"]);
});

test("a hike renamed elsewhere takes its name", async () => {
  const { kept, ask } = account();
  await saved.add(hikeOf("a"));
  const version = await sync(ask, "me", 0);
  const { changed, hike } = kept.get("a")!;
  await ask("PUT", "/hikes/a", { changed: changed + 5, hike: { ...hike!, name: "Lac" } });
  await sync(ask, "me", version);
  expect(await names()).toEqual(["Lac"]);
  // What comes from the account is not a change to send back.
  expect(await saved.get("a")).toMatchObject({ sent: true, changed: changed + 5 });
});

test("a change made here is sent, and wins over an older one", async () => {
  const { kept, ask } = account();
  await saved.add(hikeOf("a"));
  const version = await sync(ask, "me", 0);
  await new Promise((done) => setTimeout(done, 5));
  await saved.update("a", { name: "Here" });
  await sync(ask, "me", version);
  expect(kept.get("a")!.hike!.name).toBe("Here");
  expect(await names()).toEqual(["Here"]);
});

test("a hike that is removed goes from the account and from the other devices", async () => {
  const { kept, ask } = account();
  await addMissing([hikeOf("a"), hikeOf("b")]);
  await sync(ask, "me", 0);
  await new Promise((done) => setTimeout(done, 5));
  await remove("a");
  await sync(ask, "me", 0);
  expect(kept.get("a")!.hike).toBeNull();
  expect(await gone.count()).toBe(0);
  // Another device still has it.
  await saved.put({ ...hikeOf("a"), changed: START, sent: true });
  await sync(ask, "me", 0);
  expect(await names()).toEqual(["b"]);
});

test("a hike that is refused does not hold the others back", async () => {
  const { kept, ask } = account();
  await addMissing([hikeOf("a"), hikeOf("b")]);
  const picky = (async (method, path, body) => {
    if (method === "PUT" && path.endsWith("/a")) throw new Refusal();
    return ask(method, path, body);
  }) as Ask;
  await sync(picky, "me", 0);
  expect([...kept.keys()]).toEqual(["b"]);
  expect((await saved.get("a"))!.sent).toBeFalsy();
});

test("a full account is asked once, and still gives what it has", async () => {
  const { ask } = account();
  await addMissing([hikeOf("there")]);
  await sync(ask, "me", 0);
  await saved.clear();
  await addMissing([hikeOf("a"), hikeOf("b"), hikeOf("c")]);
  let sent = 0;
  await sync(
    (async (method, path, body) => {
      if (method !== "PUT") return ask(method, path, body);
      sent++;
      throw new Full();
    }) as Ask,
    "me",
    0,
  );
  expect(sent).toBe(1);
  expect(await names()).toEqual(["a", "b", "c", "there"]);
});

test("a full account still takes the changes of the hikes that it has", async () => {
  const { ask } = account();
  await addMissing([hikeOf("b")]);
  await sync(ask, "me", 0);
  await addMissing([hikeOf("a"), hikeOf("c")]);
  await saved.update("b", { name: "B" });
  const sent: string[] = [];
  await sync(
    (async (method, path, body) => {
      if (method === "PUT") sent.push(path);
      if (method === "PUT" && path !== "/hikes/b") throw new Full();
      return ask(method, path, body);
    }) as Ask,
    "me",
    0,
  );
  expect(sent).toEqual(["/hikes/a", "/hikes/b"]);
  expect((await saved.get("b"))?.sent).toBe(true);
});

test("a hike that is removed on its way to the account does not come back", async () => {
  const { ask } = account();
  await addMissing([hikeOf("a")]);
  const version = await sync(
    (async (method, path, body) => {
      const answer = await ask(method, path, body);
      if (method === "PUT") await remove("a");
      return answer;
    }) as Ask,
    "me",
    0,
  );
  expect(await names()).toEqual([]);
  await sync(ask, "me", version);
  expect(await names()).toEqual([]);
  expect(await ask("GET", "/hikes?since=0")).toMatchObject([{ id: "a", removed: true }]);
});

test("a hike that is damaged in the account stays there, and the others come", async () => {
  const { kept, ask } = account();
  await ask("PUT", "/hikes/a", { changed: START, hike: { ...write(hikeOf("a")), trace: "AAAA" } });
  await ask("PUT", "/hikes/b", { changed: START, hike: write(hikeOf("b")) });
  await sync(ask, "me", 0);
  expect(await names()).toEqual(["b"]);
  expect(kept.size).toBe(2);
});

test("the hikes of someone never go to the account of someone else", async () => {
  const [mine, other] = [account(), account()];
  await addMissing([hikeOf("a"), hikeOf("b")]);
  await sync(mine.ask, "me", 0);
  await saved.update("a", { name: "Changed while signed out" });
  await remove("b");
  await other.ask("PUT", "/hikes/b", { changed: START, hike: write(hikeOf("b", "Theirs")) });
  await sync(other.ask, "other", 0);
  expect([...other.kept.keys()]).toEqual(["b"]);
  expect(other.kept.get("b")!.hike).not.toBeNull();

  await sync(mine.ask, "me", 0);
  expect(mine.kept.get("a")!.hike!.name).toBe("Changed while signed out");
  expect(mine.kept.get("b")!.hike).toBeNull();
});

test("the hikes of an account that is no more go to the next one", async () => {
  const [mine, next] = [account(), account()];
  await saved.add(hikeOf("a"));
  await sync(mine.ask, "me", 0);
  await release("me");
  await sync(next.ask, "next", 0);
  expect([...next.kept.keys()]).toEqual(["a"]);
});

test("a clock that is ahead does not hide a later change", async () => {
  const { kept, ask } = account();
  await saved.add({ ...hikeOf("a"), changed: Date.now() + 1e9 });
  const version = await sync(ask, "me", 0);
  await ask("PUT", "/hikes/a", { changed: Date.now() + 2e9, hike: write(hikeOf("a", "Late")) });
  // The server had corrected the first one, so the later one looks older here.
  kept.get("a")!.changed = Date.now();
  await sync(ask, "me", version);
  expect(await names()).toEqual(["Late"]);
});

test("what could not be sent stays to be sent", async () => {
  const { kept, ask } = account();
  await saved.add(hikeOf("a"));
  await saved.add({ ...hikeOf("b"), owner: "me", sent: true });
  await remove("b");
  const offline = (async () => {
    throw new Error("offline");
  }) as Ask;
  await expect(sync(offline, "me", 0)).rejects.toThrow("offline");
  expect(await gone.count()).toBe(1);
  await sync(ask, "me", 0);
  expect(kept.get("a")!.hike!.name).toBe("a");
});

test("the preferences go to an account without any, then the last change wins", async () => {
  let me: Me = { preferences: null, tuned: 0 };
  const ask = (async (method, _, body: any) => {
    if (method === "PUT") me = { ...me, preferences: body.preferences, tuned: body.changed };
    return me;
  }) as Ask;
  const chosen = (weight: number): Preferences => ({ units: "metric", weight, pace: 4, away: 50 });

  // A device that was never set sends nothing.
  await syncPreferences(ask, chosen(70), 0, true);
  expect(me.preferences).toBeNull();
  const first = await syncPreferences(ask, chosen(62), 0, false);
  expect(first.tuned).toBeGreaterThan(0);
  expect((await syncPreferences(ask, chosen(80), 0, false)).preferences).toEqual(chosen(62));
  await syncPreferences(ask, chosen(64), first.tuned + 1, false);
  expect((await syncPreferences(ask, chosen(62), first.tuned, false)).preferences?.weight).toBe(64);
});
