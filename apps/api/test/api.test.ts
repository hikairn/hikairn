import { readdirSync, readFileSync } from "node:fs";
import { pack } from "@hikairn/app/trace";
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
  expect((await ines("GET", "/me")).body).toEqual({ heart: false, preferences: null, tuned: 0 });
  await put(NOW, {});
  await put(NOW - 5, { weight: 80 });
  expect((await ines("GET", "/me")).body).toMatchObject({ preferences: chosen, tuned: NOW });
  expect((await jo("GET", "/me")).body.preferences).toBeNull();
  expect((await put(NOW + 5, { weight: -1 })).status).toBe(400);
  expect((await put(NOW + 5, { language: "../" })).status).toBe(400);
});

test("the same change sent twice at once keeps its trace", async () => {
  const uma = await person("uma");
  const put = () => uma("PUT", "/hikes/u", { changed: NOW, hike: hikeOf("u") });
  await Promise.all([put(), put()]);
  expect((await uma("GET", "/hikes/u")).status).toBe(200);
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
