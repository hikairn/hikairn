import { readdirSync, readFileSync } from "node:fs";
import { pack, unpack } from "@hikairn/app/trace";
import { write, type Written } from "@hikairn/app/written";
import { generateKeyPair, SignJWT } from "jose";
import { afterAll, expect, test } from "vitest";
import { getPlatformProxy } from "wrangler";
import { createApp, type Env } from "../src/index.ts";

const [ISSUER, SITES] = ["https://clerk.test", "https://hikairn.com http://localhost:4321"];
const { publicKey, privateKey } = await generateKeyPair("RS256");
const app = createApp(() => async () => publicKey);
const { env: bindings, dispose } = await getPlatformProxy<Env>({
  configPath: new URL("../wrangler.jsonc", import.meta.url).pathname,
  persist: false,
});
afterAll(dispose);
const env = { ...bindings, ISSUER, SITES };

const MIGRATIONS = new URL("../migrations/", import.meta.url);
for (const file of readdirSync(MIGRATIONS).filter((name) => name.endsWith(".sql")))
  for (const statement of readFileSync(new URL(file, MIGRATIONS), "utf8").split(
    "--> statement-breakpoint",
  ))
    await env.DB.prepare(statement).run();

const sign = (claims: object, key = privateKey, issuer = ISSUER) =>
  new SignJWT({ azp: "https://hikairn.com", ...claims })
    .setProtectedHeader({ alg: "RS256" })
    .setIssuer(issuer)
    .setExpirationTime("1m")
    .sign(key);
/** Someone who is signed in, and what they ask. */
async function person(sub: string) {
  const token = await sign({ sub });
  return async (method: string, path: string, body?: object) => {
    const response = await app.request(
      `/api${path}`,
      {
        method,
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        ...(body && { body: JSON.stringify(body) }),
      },
      env,
    );
    return { status: response.status, body: (await response.json()) as any };
  };
}
const NOW = Date.now() - 60_000;
const hikeOf = (id: string, name = id, heart?: number): Written =>
  write({
    id,
    name,
    made: 1_784_000_000_000,
    outing: true,
    stops: [],
    trace: pack([
      [
        { lat: 46.4, lon: 8.05, time: 1_784_000_000_000, heart },
        { lat: 46.41, lon: 8.06, time: 1_784_000_600_000 },
      ],
    ]),
    summary: { distance: 1350, ascent: 80, descent: 3, hours: 0.2, grade: null, estimated: true },
  });
const traces = async () => (await env.TRACES.list()).objects.map(({ key }) => key);

test("only good sessions come in", async () => {
  const ask = async (token?: string) =>
    (
      await app.request(
        "/api/hikes",
        { headers: token ? { Authorization: `Bearer ${token}` } : {} },
        env,
      )
    ).status;
  const other = (await generateKeyPair("RS256")).privateKey;
  expect(await ask()).toBe(401);
  expect(await ask("nothing")).toBe(401);
  expect(await ask(await sign({ sub: "a" }, other))).toBe(401);
  expect(await ask(await sign({ sub: "a" }, privateKey, "https://other.test"))).toBe(401);
  expect(await ask(await sign({ sub: "a", azp: "https://evil.test" }))).toBe(401);
  expect(await ask(await sign({ sub: "a", sts: "pending" }))).toBe(401);
  expect(await ask(await sign({}))).toBe(401);
  expect(await ask(await sign({ sub: "a" }))).toBe(200);
});

test("a hike comes back whole, and changes are told from a version on", async () => {
  const anna = await person("anna");
  const hike = hikeOf("one", "Lac & col");
  expect((await anna("PUT", "/hikes/one", { changed: NOW, hike })).body).toEqual({ kept: true });
  await anna("PUT", "/hikes/two", { changed: NOW, hike: hikeOf("two") });
  expect((await anna("GET", "/hikes/one")).body).toEqual({ changed: NOW, hike });

  const all = (await anna("GET", "/hikes")).body;
  expect(all.map(({ id }: Written) => id)).toEqual(["one", "two"]);
  expect(all[0]).not.toHaveProperty("owner");
  const since = all[1].version;
  expect((await anna("GET", `/hikes?since=${since}`)).body).toEqual([]);
  await anna("PUT", "/hikes/one", { changed: NOW + 1, hike: { ...hike, name: "Col" } });
  expect((await anna("GET", `/hikes?since=${since}`)).body).toMatchObject([
    { id: "one", name: "Col" },
  ]);
});

test("the last change wins, whichever comes first, and only its trace stays", async () => {
  const ben = await person("ben");
  const put = (changed: number, name: string) =>
    ben("PUT", "/hikes/x", { changed, hike: hikeOf("x", name) });
  await put(NOW + 5, "new");
  expect((await put(NOW, "old")).body).toEqual({ kept: false });
  expect((await ben("GET", "/hikes/x")).body.hike.name).toBe("new");
  // The same change sent twice, as when the answer was lost.
  await put(NOW + 5, "new");
  expect((await ben("GET", "/hikes/x")).status).toBe(200);
  expect((await traces()).filter((key) => key.includes("/x/"))).toHaveLength(1);
  // A clock that is years ahead does not win for ever.
  await put(NOW * 2, "future");
  expect((await ben("GET", "/hikes/x")).body.changed).toBeLessThanOrEqual(Date.now());
});

test("a hike that is removed goes from everywhere, but an older change does not remove it", async () => {
  const cleo = await person("cleo");
  await cleo("PUT", "/hikes/y", { changed: NOW + 5, hike: hikeOf("y", "Secret") });
  expect((await cleo("DELETE", "/hikes/y", { changed: NOW })).body).toEqual({ kept: false });
  expect((await cleo("GET", "/hikes/y")).status).toBe(200);
  expect((await cleo("DELETE", "/hikes/y", { changed: NOW + 9 })).body).toEqual({ kept: true });
  expect((await cleo("GET", "/hikes/y")).status).toBe(404);
  expect((await cleo("GET", "/hikes")).body).toMatchObject([{ id: "y", removed: true, name: "" }]);
  expect((await traces()).some((key) => key.includes("/y/"))).toBe(false);
});

test("nobody reaches the hikes of someone else", async () => {
  const [dan, eve] = [await person("dan"), await person("eve")];
  await dan("PUT", "/hikes/z", { changed: NOW, hike: hikeOf("z", "Home") });
  expect((await eve("GET", "/hikes/z")).status).toBe(404);
  expect((await eve("GET", "/hikes")).body).toEqual([]);
  await eve("DELETE", "/hikes/z", { changed: NOW + 9 });
  await eve("PUT", "/hikes/z", { changed: NOW + 9, hike: hikeOf("z", "Mine") });
  await eve("DELETE", "/me");
  expect((await dan("GET", "/hikes/z")).body.hike.name).toBe("Home");
});

test("what is damaged is refused", async () => {
  const fay = await person("fay");
  const good = hikeOf("h");
  const damaged = `${good.trace.slice(0, 8)}${good.trace[8] === "A" ? "B" : "A"}${good.trace.slice(9)}`;
  for (const body of [
    {},
    { changed: NOW },
    { changed: -1, hike: good },
    { changed: NOW, hike: { ...good, trace: damaged } },
    { changed: NOW, hike: { ...good, trace: "" } },
    { changed: NOW, hike: { ...good, name: "x".repeat(300) } },
    { changed: NOW, hike: { ...good, id: "other" } },
  ])
    expect((await fay("PUT", "/hikes/h", body)).status).toBe(400);
  expect((await fay("GET", "/hikes")).body).toEqual([]);
});

test("a heart rate is only kept for those who agreed, until they change their mind", async () => {
  const hana = await person("hana");
  const put = async () =>
    (await hana("PUT", "/hikes/h", { changed: NOW, hike: hikeOf("h", "h", 120) })).status;
  expect(await put()).toBe(403);
  await hana("PUT", "/me", { heart: true });
  expect(await put()).toBe(200);
  await hana("PUT", "/me", { heart: false });
  expect(await put()).toBe(403);
});

test("the preferences follow someone, the last change winning", async () => {
  const [ines, jo] = [await person("ines"), await person("jo")];
  const chosen = { language: "fr", units: "metric", weight: 62, pace: 4.5, away: null };
  const put = (changed: number, about: object) =>
    ines("PUT", "/me/preferences", { changed, preferences: { ...chosen, ...about } });
  const { body } = await ines("GET", "/me");
  expect(body).toMatchObject({ preferences: null, tuned: 0, open: false });
  expect(body.handle).toMatch(/^cairn\d{6}$/);
  await put(NOW, {});
  await put(NOW - 5, { weight: 80 });
  expect((await ines("GET", "/me")).body).toMatchObject({ preferences: chosen, tuned: NOW });
  expect((await jo("GET", "/me")).body.preferences).toBeNull();
  expect((await put(NOW + 5, { weight: -1 })).status).toBe(400);
  expect((await put(NOW + 5, { language: "../" })).status).toBe(400);
});

/** Someone with a name, and a hike that they share. */
async function named(handle: string, open = false) {
  const ask = await person(handle);
  await ask("PUT", "/me/profile", { handle, picture: "", open });
  const hike = { ...hikeOf("w", `Walk of ${handle}`, 120), shared: true };
  await ask("PUT", "/me", { heart: true });
  await ask("PUT", "/hikes/w", { changed: NOW, hike });
  await ask("PUT", "/hikes/secret", { changed: NOW, hike: hikeOf("secret") });
  return ask;
}
const hikesOf = async (ask: Awaited<ReturnType<typeof person>>, handle: string) =>
  (await ask("GET", `/people/${handle}`)).body.hikes?.map(({ id }: { id: string }) => id) ?? null;

test("friends see what each other shares, once both agree", async () => {
  const [kai, lou, mia] = [await named("kai"), await named("lou"), await named("mia")];
  expect(await hikesOf(lou, "kai")).toBeNull();
  await kai("PUT", "/friends/lou");
  // Asking twice does not accept.
  await kai("PUT", "/friends/lou");
  expect(await hikesOf(kai, "lou")).toBeNull();
  expect((await lou("GET", "/me")).body.waiting).toBe(1);
  expect((await lou("GET", "/friends")).body).toEqual([
    { handle: "kai", picture: "", bond: "asking" },
  ]);

  await lou("PUT", "/friends/kai");
  expect(await hikesOf(kai, "lou")).toEqual(["w"]);
  expect(await hikesOf(lou, "kai")).toEqual(["w"]);
  expect(await hikesOf(mia, "kai")).toBeNull();

  const { status, body } = await lou("GET", "/people/kai/hikes/w");
  expect(status).toBe(200);
  const trace = unpack(Uint8Array.from(atob(body.trace), (letter) => letter.charCodeAt(0)));
  expect(trace[0][0].lat).toBeCloseTo(46.4, 5);
  expect(trace.flat().every(({ heart }) => heart === undefined)).toBe(true);
  expect((await lou("GET", "/people/kai/hikes/secret")).status).toBe(404);
  expect((await mia("GET", "/people/kai/hikes/w")).status).toBe(404);
  expect((await mia("PUT", "/people/kai/hikes/w/like")).status).toBe(404);

  await lou("DELETE", "/friends/kai");
  expect(await hikesOf(kai, "lou")).toBeNull();
  expect((await kai("GET", "/people/lou/hikes/w")).status).toBe(404);
});

test("an open profile is found by its first letters, and a private one by its whole name", async () => {
  const [nora, noam] = [await named("nora", true), await named("noam")];
  const found = async (start: string) =>
    (await noam("GET", `/people?start=${start}`)).body.map(({ handle }: any) => handle);
  expect(await found("no")).toEqual(["nora"]);
  expect((await nora("GET", "/people?start=noa")).body).toEqual([]);
  expect((await nora("GET", "/people?start=noam")).body).toHaveLength(1);
  expect(await found("%25")).toEqual([]);
  expect(await hikesOf(noam, "nora")).toEqual(["w"]);
  // Nothing private comes with it.
  expect(Object.keys((await noam("GET", "/people/nora")).body).sort()).toEqual([
    "bond",
    "handle",
    "hikes",
    "open",
    "picture",
  ]);
});

test("a name is only taken once, and a picture only comes from Clerk", async () => {
  const [oda, pia] = [await named("oda"), await person("pia")];
  const put = async (about: object) =>
    (await pia("PUT", "/me/profile", { handle: "pia", picture: "", open: false, ...about })).status;
  expect(await put({ handle: "oda" })).toBe(409);
  expect(await put({ handle: "a b" })).toBe(400);
  expect(await put({ picture: "https://example.com/a.png" })).toBe(400);
  expect(await put({ picture: "https://img.clerk.com/abc?width=120" })).toBe(200);
  expect((await pia("PUT", "/friends/pia")).status).toBe(400);
  expect((await oda("PUT", "/friends/nobody")).status).toBe(404);
});

test("likes count once for each person, and go with the one who leaves", async () => {
  const [quin, rosa] = [await named("quin", true), await named("rosa")];
  const likes = async () => {
    const [{ likes, isLiked }] = (await rosa("GET", "/people/quin")).body.hikes;
    return { likes, isLiked };
  };
  await rosa("PUT", "/people/quin/hikes/w/like");
  await rosa("PUT", "/people/quin/hikes/w/like");
  expect(await likes()).toEqual({ likes: 1, isLiked: true });
  await rosa("DELETE", "/people/quin/hikes/w/like");
  expect(await likes()).toEqual({ likes: 0, isLiked: false });
  await rosa("PUT", "/people/quin/hikes/w/like");
  await quin("PUT", "/friends/rosa");
  await rosa("DELETE", "/me");
  expect((await quin("GET", "/people/quin")).body.hikes[0].likes).toBe(0);
  expect((await quin("GET", "/friends")).body).toEqual([]);
});

test("someone who leaves takes everything away", async () => {
  const gus = await person("gus");
  for (const id of ["1", "2/../3", "é"])
    await gus("PUT", `/hikes/${encodeURIComponent(id)}`, { changed: NOW, hike: hikeOf(id) });
  const before = (await traces()).length;
  expect((await gus("GET", "/hikes")).body).toHaveLength(3);
  await gus("DELETE", "/me");
  expect((await traces()).length).toBe(before - 3);
  expect((await gus("GET", "/hikes")).body).toEqual([]);
});
