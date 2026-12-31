import CheapRuler from "cheap-ruler";
import { DOMParser } from "linkedom";
import { describe, expect, it } from "vitest";
import {
  analyze,
  analyzeLong,
  densify,
  findRoute,
  FINE,
  fromTile,
  judge,
  lengthOf,
  type LonLat,
  parseGpx,
  Relief,
  type RouteResult,
  slice,
  summarize,
  TILE_SIZE,
  toGpx,
  toTile,
  type Trail,
  TrailIndex,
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
  summarize(await analyze(line, terrain(height)));

/** Flat ground that drops eastward, starting `start` meters from the trail. */
const cliff = (drop: number, start: number, width: number) => (east: number) =>
  1000 - drop * Math.min(1, Math.max(0, (east - start) / width));

describe("exposure", () => {
  it("is nil on flat ground", async () => {
    expect((await summaryOf(() => 1000)).exposure).toMatchObject({ level: 0, side: null });
  });

  it("sees a cliff and names its side", async () => {
    expect((await summaryOf(cliff(80, 4, 20))).exposure).toMatchObject({ level: 4, side: "right" });
    const back = await summaryOf(cliff(80, 4, 20), [...north].reverse());
    expect(back.exposure).toMatchObject({ level: 4, side: "left" });
  });

  it("keeps to its side where two ways meet, whose common point comes twice", async () => {
    const twice = [at(0, 0), at(0, 100), at(0, 100), at(0, 200)];
    expect((await summaryOf(cliff(80, 4, 20), twice)).exposure).toMatchObject({
      level: 4,
      side: "right",
    });
    const across = [at(0, 0), at(100, 0), at(100, 0), at(200, 0)];
    expect(
      (await summaryOf((_, north) => cliff(80, 4, 20)(-north), across)).exposure,
    ).toMatchObject({ level: 4, side: "right" });
  });

  it("grows with the height of the drop", async () => {
    expect((await summaryOf(cliff(16, 3, 8))).exposure.level).toBe(2);
    expect((await summaryOf(cliff(30, 3, 8))).exposure.level).toBe(3);
  });

  it("separates the mapped line from the worst plausible one, and leaves out what is further", async () => {
    expect((await summaryOf(cliff(80, 4, 20))).exposure).toMatchObject({ level: 4, mapped: 0 });
    expect((await summaryOf(cliff(80, 17, 20))).exposure).toMatchObject({ level: 0, mapped: 0 });
  });

  it("goes on past a ledge that is too short to stop the fall", async () => {
    const steps = (ledge: number) => (east: number) =>
      cliff(18, 3, 8)(east) + cliff(18, 11 + ledge, 8)(east) - 1000;
    expect((await summaryOf(cliff(18, 3, 8))).exposure.level).toBe(2);
    expect((await summaryOf(steps(6))).exposure.level).toBe(3);
    expect((await summaryOf(steps(60))).exposure.level).toBe(2);
  });

  it("tells at least what it knows where the relief ends", async () => {
    const [x, y] = toTile(origin, FINE).map(Math.floor);
    const slope = terrain((east, up) => 1000 - 0.8 * Math.hypot(east, up));
    const heights = await slope.near([origin], 0);
    const line = [0.5, 0.5].map((_, i): LonLat =>
      fromTile([x + 1 - 2 / TILE_SIZE, y + 0.5 + i / 50], FINE),
    );
    expect(judge(densify(line), heights).coarse).toMatch(/^1+$/);
    // The same tile, once those around it are there too.
    expect(judge(densify(line), await slope.near([origin], 3000)).coarse).toMatch(/^0+$/);
  });

  it("counts a steep slope without a cliff, but not a gentle one", async () => {
    const slope = (degrees: number) => (east: number) =>
      1000 - east * Math.tan((degrees * Math.PI) / 180);
    expect((await summaryOf(slope(40))).exposure.level).toBe(4);
    expect((await summaryOf(slope(25))).exposure.level).toBe(0);
  });

  it("proves a drop on coarse relief, but never that there is none", async () => {
    const coarse = async (drop: number) =>
      summarize(
        await analyze(
          north,
          terrain((east) => 1000 - drop * east, 12),
        ),
      ).exposure;
    expect(await coarse(2)).toMatchObject({ level: 4, side: "right", unknown: 0, atLeast: true });
    expect(await coarse(0.1)).toMatchObject({ level: null, mapped: null, longest: null });
  });
});

describe("long lines", () => {
  const winding = Array.from({ length: 30 }, (_, i) => at(i * 700, (i % 2) * 300));

  it("are rated part by part as in one go", async () => {
    // The sea is enough, as the grades come from the map.
    const relief = new Relief(async () => null);
    const told: number[] = [];
    const [whole, parts] = [
      await analyze(winding, relief, (segment) => ({ kind: "path", grade: 1 + (segment % 5) })),
      await analyzeLong(winding, relief, (_, first) => {
        told.push(first);
        return (segment) => ({ kind: "path", grade: 1 + ((first + segment) % 5) });
      }),
    ];
    expect(told.length).toBeGreaterThan(1);
    expect(parts.points.map(([lon, lat]) => [lon, lat])).toEqual(
      whole.points.map(([lon, lat]) => [lon, lat]),
    );
    expect(parts.grade).toBe(whole.grade);
  });

  it("are measured where each part is, as a degree gets narrower to the north", () => {
    const degree = (lat: number) =>
      lengthOf([
        [6, lat],
        [7, lat],
      ]);
    expect(
      lengthOf([
        [6, 40],
        [6, 50],
        [7, 50],
      ]) -
        lengthOf([
          [6, 40],
          [6, 50],
        ]),
    ).toBeCloseTo(degree(50), 0);
  });
});

describe("summary", () => {
  it("measures distance and climb", async () => {
    const { distance, ascent, descent } = await summaryOf(
      (_, y) => 1000 + y / 10,
      [at(0, 0), at(0, 1000)],
    );
    expect(distance).toBeCloseTo(1000, 0);
    expect(ascent).toBeGreaterThan(90);
    expect(ascent).toBeLessThan(101);
    expect(descent).toBe(0);
  });

  it("follows the hardest mapped passage and tells what nobody graded", async () => {
    const line = [at(0, 0), at(0, 500), at(0, 600), at(0, 1000)];
    const track = await analyze(
      line,
      terrain(() => 1000),
      (segment) => (segment === 2 ? undefined : { kind: "path", grade: segment ? 3 : 1 }),
    );
    const { grade } = summarize(track);
    expect(grade.level).toBe(3);
    expect(grade.length).toBeCloseTo(100, 0);
    expect(grade.longest.length).toBeCloseTo(100, 0);
    expect(grade.unknown).toBeCloseTo(0.4, 2);
  });

  it("gives no grade to a way that nobody graded, however steep", async () => {
    expect((await summaryOf((_, y) => 1000 + y)).grade).toMatchObject({
      level: null,
      unknown: expect.closeTo(1),
    });
  });
});

function trail(id: string, line: LonLat[], grade: number | "?"): Trail {
  const fill = (value: string) => value.repeat(line.length - 1);
  return {
    id,
    kind: "path",
    points: line.map(([lon, lat]) => [lon, lat, 1000]),
    grade: fill(String(grade)),
    left: fill("1"),
    right: fill("0"),
    mapped: fill("0"),
    coarse: fill("0"),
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
  const [start, end] = [
    { trail: direct, index: 0 },
    { trail: direct, index: 2 },
  ];
  const anything = { grade: 6, exposure: 4 };

  it("takes the short way when allowed and the detour otherwise", () => {
    expect(found(findRoute(trails, start, end, anything)).grade).toBe("44");
    expect(found(findRoute(trails, start, end, { grade: 2, exposure: 4 })).grade).toBe("22");
  });

  it("prefers a graded way to one that nobody graded, unless it is far longer", () => {
    const unknown = trail("unknown", [at(0, 0), at(0, 100)], "?");
    const between = (graded: Trail) =>
      found(
        findRoute(
          new TrailIndex([unknown, graded]),
          { trail: unknown, index: 0 },
          { trail: unknown, index: 1 },
          anything,
        ),
      ).grade;
    expect(between(detour)).toBe("22");
    expect(between(trail("far", [at(0, 100), at(250, 50), at(0, 0)], 2))).toBe("?");
  });

  it("swaps sides when a trail is walked backwards", () => {
    expect(found(findRoute(trails, start, end, { grade: 2, exposure: 4 }))).toMatchObject({
      left: "00",
      right: "11",
    });
    expect(slice(slice(direct, 2, 0), 2, 0)).toEqual(slice(direct, 0, 2));
  });

  it("starts and ends in the middle of trails", () => {
    const { points } = found(
      findRoute(trails, { trail: direct, index: 1 }, { trail: detour, index: 1 }, anything),
    );
    expect(points[0]).toEqual(direct.points[1]);
    expect(points.at(-1)).toEqual(detour.points[1]);
  });

  it("says which limit is in the way", () => {
    const result = findRoute(trails, start, end, { grade: 1, exposure: 4 });
    expect(result).toMatchObject({ status: "blocked", needs: { grade: 2, exposure: 4 } });
  });

  it("joins a trail that ends beside another one, as at the edge of a map tile", () => {
    const side = trail("side", [at(80, 52), at(3, 52)], 1);
    const { points } = found(
      findRoute(new TrailIndex([direct, side]), { trail: side, index: 0 }, start, anything),
    );
    expect(points[0]).toEqual(side.points[0]);
    expect(points.at(-1)).toEqual(direct.points[0]);
  });

  it("starts from a way that leads somewhere, rather than from a closer one that is cut off", () => {
    const yard = trail("yard", [at(0, 5), at(60, 5)], 1);
    const road = trail("road", [at(0, 40), at(400, 40), at(900, 40)], 1);
    const alley = trail("alley", [at(0, 40), at(0, 20)], 1);
    const nearest = (...trails: Trail[]) =>
      new TrailIndex(trails).nearestWayOut(at(0, 0), 300)?.trail.id;
    expect(nearest(yard, road)).toBe("road");
    expect(nearest(yard, road, alley)).toBe("alley");
    expect(nearest(yard)).toBe("yard");
  });

  it("reports trails that are not connected", () => {
    const island = trail("island", [at(900, 0), at(900, 50)], 1);
    const result = findRoute(
      new TrailIndex([direct, detour, island]),
      start,
      { trail: island, index: 0 },
      anything,
    );
    expect(result.status).toBe("unreachable");
  });
});

it("reads back the GPX it writes", () => {
  const text = toGpx("Lac & refuge", [
    [6.4, 44.9, 1800],
    [6.41, 44.91, 1900],
  ]);
  const { name, parts } = parseGpx(
    new DOMParser().parseFromString(text, "text/xml") as unknown as Document,
  );
  expect(name).toBe("Lac & refuge");
  expect(parts).toEqual([
    [
      { lon: 6.4, lat: 44.9, ele: 1800 },
      { lon: 6.41, lat: 44.91, ele: 1900 },
    ],
  ]);
});

it("reads the parts of a GPX file, with the times and the heart rate of a watch", () => {
  const point = (lat: number, more: string) => `<trkpt lat="${lat}" lon="8">${more}</trkpt>`;
  const beat = (rate: number) =>
    `<extensions><gpxtpx:TrackPointExtension xmlns:gpxtpx="x"><gpxtpx:hr>${rate}</gpxtpx:hr></gpxtpx:TrackPointExtension></extensions>`;
  const text = `<gpx><trk><trkseg>${point(46, `<time>2026-07-14T06:00:00Z</time>${beat(90)}`)}${point(46.1, "<time>2026-07-14T07:00:00Z</time>")}</trkseg><trkseg>${point(46.2, "<ele>1900</ele>")}${point(46.3, "")}</trkseg></trk></gpx>`;
  const { parts } = parseGpx(
    new DOMParser().parseFromString(text, "text/xml") as unknown as Document,
  );
  const start = Date.UTC(2026, 6, 14, 6);
  expect(parts).toEqual([
    [
      { lat: 46, lon: 8, time: start, heart: 90 },
      { lat: 46.1, lon: 8, time: start + 3_600_000 },
    ],
    [
      { lat: 46.2, lon: 8, ele: 1900 },
      { lat: 46.3, lon: 8 },
    ],
  ]);
});
