import CheapRuler from "cheap-ruler";
import { DOMParser } from "linkedom";
import { describe, expect, it } from "vitest";
import {
  analyse, findRoute, linkTrails, type LonLat, parseGpx, Relief, type RouteResult, slice, summarise, TILE_SIZE, toGpx, type Trail, TrailIndex,
} from "../src/index.ts";

const origin: LonLat = [6.4, 44.9];
const ruler = new CheapRuler(origin[1], "meters");
const at = (east: number, north: number): LonLat => ruler.offset(origin, east, north);

/** Relief defined by a height for each distance east and north of the origin. */
function terrain(height: (east: number, north: number) => number, maxZoom = 14) {
  return new Relief(async (z, x, y) => {
    if (z > maxZoom) return null;
    const scale = 2 ** z * TILE_SIZE;
    return Float32Array.from({ length: TILE_SIZE ** 2 }, (_, i) => {
      const px = x * TILE_SIZE + (i % TILE_SIZE) + 0.5;
      const py = y * TILE_SIZE + Math.floor(i / TILE_SIZE) + 0.5;
      const lon = (px / scale) * 360 - 180;
      const lat = (Math.atan(Math.sinh(Math.PI * (1 - (2 * py) / scale))) * 180) / Math.PI;
      return height((lon - origin[0]) * ruler.kx, (lat - origin[1]) * ruler.ky);
    });
  });
}

const north = [at(0, 0), at(0, 200)];
const summaryOf = async (height: (east: number, north: number) => number, line = north) =>
  summarise((await analyse(line, terrain(height))).track);

/** Flat ground that drops eastwards, starting `start` metres from the trail. */
const cliff = (drop: number, start: number, width: number) => (east: number) =>
  1000 - drop * Math.min(1, Math.max(0, (east - start) / width));

describe("exposure", () => {
  it("is nil on flat ground", async () => {
    const { exposure, grade } = await summaryOf(() => 1000);
    expect(exposure).toMatchObject({ level: 0, side: null });
    expect(grade.level).toBe(1);
  });

  it("sees a cliff and names its side", async () => {
    expect((await summaryOf(cliff(80, 4, 20))).exposure).toMatchObject({ level: 4, mapped: 4, side: "right" });
    const back = await summaryOf(cliff(80, 4, 20), [...north].reverse());
    expect(back.exposure).toMatchObject({ level: 4, side: "left" });
  });

  it("grows with the height of the drop", async () => {
    expect((await summaryOf(cliff(11, 3, 8))).exposure.level).toBe(2);
    expect((await summaryOf(cliff(30, 3, 8))).exposure.level).toBe(3);
  });

  it("separates the mapped line from the worst plausible one", async () => {
    expect((await summaryOf(cliff(80, 17, 20))).exposure).toMatchObject({ level: 4, mapped: 0 });
  });

  it("counts a steep slope without a cliff, but not a gentle one", async () => {
    const slope = (degrees: number) => (east: number) => 1000 - east * Math.tan((degrees * Math.PI) / 180);
    expect((await summaryOf(slope(40))).exposure.level).toBe(4);
    expect((await summaryOf(slope(25))).exposure.level).toBe(0);
  });

  it("proves a drop on coarse relief, but never that there is none", async () => {
    const coarse = async (drop: number) => summarise((await analyse(north, terrain((east) => 1000 - drop * east, 12))).track).exposure;
    expect(await coarse(2)).toMatchObject({ level: 4, side: "right", unknown: 0, atLeast: true });
    expect(await coarse(0.1)).toMatchObject({ level: null, mapped: null, longest: null });
  });
});

describe("links between trails", () => {
  const road = [at(0, 0), at(0, 600)];
  const lengthOf = (line: LonLat[]) => ruler.lineDistance(line);

  it("follows the road from a trail to the next one, and no further", () => {
    const links = linkTrails([[at(-300, 100), at(0, 100)], [at(0, 400), at(300, 400)]], [road]);
    expect(links).toHaveLength(1);
    expect(Math.abs(lengthOf(links[0]) - 300)).toBeLessThan(12);
  });

  it("closes a loop whose both ends are on the road", () => {
    expect(linkTrails([[at(0, 100), at(300, 200), at(0, 400)]], [road])).toHaveLength(1);
  });

  it("joins neighbours only, across roads that meet", () => {
    const crossing = [at(0, 300), at(500, 300)];
    const trails = [[at(-300, 0), at(0, 0)], [at(-300, 200), at(0, 200)], [at(500, 300), at(800, 300)]];
    expect(linkTrails(trails, [road, crossing]).map((link) => Math.round(lengthOf(link))).sort()).toEqual([200, 600]);
  });

  it("ignores trails that go on, and those too far apart", () => {
    expect(linkTrails([[at(-300, 100), at(0, 100)], [at(0, 100), at(300, 100)], [at(0, 400), at(300, 400)]], [road])).toEqual([]);
    expect(linkTrails([[at(-300, 0), at(0, 0)], [at(0, 2000), at(300, 2000)]], [[at(0, 0), at(0, 2000)]])).toEqual([]);
  });
});

describe("summary", () => {
  it("measures distance and climb", async () => {
    const { distance, ascent, descent } = await summaryOf((_, y) => 1000 + y / 10, [at(0, 0), at(0, 1000)]);
    expect(distance).toBeCloseTo(1000, 0);
    expect(ascent).toBeGreaterThan(90);
    expect(ascent).toBeLessThan(101);
    expect(descent).toBe(0);
  });

  it("follows the hardest mapped passage and flags guesses", async () => {
    const line = [at(0, 0), at(0, 500), at(0, 600), at(0, 1000)];
    const { track } = await analyse(line, terrain(() => 1000), (segment) =>
      segment === 2 ? undefined : { kind: "path", grade: segment ? 3 : 1 });
    const { grade } = summarise(track);
    expect(grade.level).toBe(3);
    expect(grade.length).toBeCloseTo(100, 0);
    expect(grade.longest.length).toBeCloseTo(100, 0);
    expect(grade.estimated).toBeCloseTo(0.4, 2);
  });
});

function trail(id: string, line: LonLat[], grade: number): Trail {
  const fill = (value: string) => value.repeat(line.length - 1);
  return {
    id,
    kind: "path",
    points: line.map(([lon, lat]) => [lon, lat, 1000]),
    grade: fill(String(grade)),
    source: fill("o"),
    left: fill("1"),
    right: fill("0"),
    mapped: fill("0"), coarse: fill("0"),
    visibility: fill("1"),
    equipped: fill("0"),
  };
}

function found(result: RouteResult) {
  if (result.status !== "found") throw new Error(result.status);
  return result.track;
}

describe("routing", () => {
  const direct = trail("direct", [at(0, 0), at(0, 50), at(0, 100)], 4);
  const detour = trail("detour", [at(0, 100), at(100, 50), at(0, 0)], 2);
  const trails = new TrailIndex([direct, detour]);
  const stops = [{ trail: direct, index: 0 }, { trail: direct, index: 2 }];
  const anything = { grade: 6, exposure: 4 };

  it("takes the short way when allowed and the detour otherwise", () => {
    expect(found(findRoute(trails, stops, anything)).grade).toBe("44");
    expect(found(findRoute(trails, stops, { grade: 2, exposure: 4 })).grade).toBe("22");
  });

  it("swaps sides when a trail is walked backwards", () => {
    expect(found(findRoute(trails, stops, { grade: 2, exposure: 4 }))).toMatchObject({ left: "00", right: "11" });
    expect(slice(slice(direct, 2, 0), 2, 0)).toEqual(slice(direct, 0, 2));
  });

  it("starts in the middle of a trail and passes through every stop", () => {
    const { points } = found(findRoute(trails, [{ trail: direct, index: 1 }, { trail: detour, index: 1 }, stops[0]], anything));
    expect(points[0]).toEqual(direct.points[1]);
    expect(points).toContainEqual(detour.points[1]);
    expect(points.at(-1)).toEqual(direct.points[0]);
  });

  it("says which limit is in the way", () => {
    const result = findRoute(trails, stops, { grade: 1, exposure: 4 });
    expect(result).toMatchObject({ status: "blocked", needs: { grade: 2, exposure: 4 } });
  });

  it("joins a trail that ends beside another one, as at the edge of a map tile", () => {
    const side = trail("side", [at(80, 52), at(3, 52)], 1);
    const { points } = found(findRoute(new TrailIndex([direct, side]), [{ trail: side, index: 0 }, stops[0]], anything));
    expect(points[0]).toEqual(side.points[0]);
    expect(points.at(-1)).toEqual(direct.points[0]);
  });

  it("reports trails that are not connected", () => {
    const island = trail("island", [at(900, 0), at(900, 50)], 1);
    const result = findRoute(new TrailIndex([direct, detour, island]), [stops[0], { trail: island, index: 0 }], anything);
    expect(result.status).toBe("unreachable");
  });
});

it("reads back the GPX it writes", () => {
  const text = toGpx("Lac & refuge", [[6.4, 44.9, 1800], [6.41, 44.91, 1900]]);
  const { name, line } = parseGpx(new DOMParser().parseFromString(text, "text/xml") as unknown as Document);
  expect(name).toBe("Lac & refuge");
  expect(line).toEqual([[6.4, 44.9], [6.41, 44.91]]);
});
