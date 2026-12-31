import {
  ANTENNAS,
  ANTENNAS_SIZE,
  ANTENNAS_ZOOM,
  chanceAt,
  COARSE,
  generationOf,
  operatorOf,
  OPERATORS,
  PAD,
  Painter,
  REACH,
  SIZE,
  ZOOM,
} from "@hikairn/coverage";
import {
  DISTANT_ZOOM,
  type LonLat,
  metersAcross,
  modulo,
  TILE_SIZE,
  tileAt,
} from "@hikairn/engine";
import { readRed } from "@hikairn/wasm";
import { expose } from "comlink";
import PQueue from "p-queue";
import type { Networks } from "../networks.ts";
import { find, findBitmap, getJson } from "./fetch.ts";
import { once } from "./memory.ts";
import { RELIEF_TILES, tileUrl } from "./sources.ts";

/** Tiles of relief and files of antennas across the world. */
const [TILES, FILES] = [2 ** DISTANT_ZOOM, 2 ** ANTENNAS_ZOOM];
/** Pixels of relief across a picture. */
const WIDE = SIZE * COARSE;

/** A tile of relief, or `null` at sea. Its colors are heights, so nothing may change them. */
const loadRelief = once(async (x: number, y: number) =>
  y >= 0 && y < TILES
    ? findBitmap(tileUrl(RELIEF_TILES, DISTANT_ZOOM, x, y), {
        premultiplyAlpha: "none",
        colorSpaceConversion: "none",
      })
    : null,
);

const loadAntennas = once(async (x: number, y: number) => {
  const response = await find(location.origin + tileUrl(ANTENNAS, ANTENNAS_ZOOM, x, y));
  return new Uint16Array(response ? await response.arrayBuffer() : []);
});

const loadOperators = once(() => getJson<string[]>(location.origin + OPERATORS));

/** Meters across a pixel of the relief of a picture, then how many of them antennas reach. */
function scaleOf(y: number) {
  const meters = metersAcross({ zoom: ZOOM, x: 0, y }) / WIDE;
  return { meters, reach: REACH / meters + PAD * COARSE };
}

/**
 * Where a picture starts among squares of so many pixels of relief, along a side, then the first
 * and the last of those that antennas reach it through.
 */
function around(place: number, reach: number, size: number) {
  const start = place * WIDE;
  return {
    start,
    first: Math.floor((start - reach) / size),
    last: Math.floor((start + WIDE + reach) / size),
  };
}

/** Numbers for each antenna in a file, and in `antennasAround`: its column, its row, then its kind. */
const NUMBERS = 3;

/**
 * Antennas that reach a picture, by their column and row from its corner. Those of every file take
 * turns, so that they stay mixed.
 */
const antennasAround = once(async (x: number, y: number) => {
  const { reach } = scaleOf(y);
  const [across, down] = [x, y].map((place) => around(place, reach, ANTENNAS_SIZE));
  const files: Promise<{ west: number; north: number; antennas: Uint16Array }>[] = [];
  for (let column = across.first; column <= across.last; column++) {
    for (let row = Math.max(down.first, 0); row <= Math.min(down.last, FILES - 1); row++) {
      files.push(
        loadAntennas(modulo(column, FILES), row).then((antennas) => ({
          west: column * ANTENNAS_SIZE - across.start,
          north: row * ANTENNAS_SIZE - down.start,
          antennas,
        })),
      );
    }
  }
  const loaded = await Promise.all(files);
  const found: number[] = [];
  const near = (value: number) => value >= -reach && value < WIDE + reach;
  const longest = Math.max(...loaded.map(({ antennas }) => antennas.length));
  for (let i = 0; i < longest; i += NUMBERS) {
    for (const { west, north, antennas } of loaded) {
      const [column, row] = [west + antennas[i], north + antennas[i + 1]];
      if (near(column) && near(row)) found.push(column, row, antennas[i + 2]);
    }
  }
  return Int32Array.from(found);
});

/** Places of the antennas that count, one after the other. Several on the same pixel are worth one. */
async function placesOf(antennas: Int32Array, least: number, operators: string[]) {
  const names = operators.length ? await loadOperators() : [];
  const chosen = new Set(operators.map((name) => names.indexOf(name)));
  const [places, seen] = [[] as number[], new Set<number>()];
  for (let i = 0; i < antennas.length; i += NUMBERS) {
    const [column, row, kind] = [antennas[i], antennas[i + 1], antennas[i + 2]];
    const place = row * 2 ** 16 + column;
    if (
      generationOf(kind) < least ||
      (chosen.size && !chosen.has(operatorOf(kind))) ||
      seen.has(place)
    )
      continue;
    seen.add(place);
    places.push(column, row);
  }
  return new Int16Array(places);
}

let painter: Painter | undefined;
/** The painter has a single canvas, so pictures wait for each other. */
const painting = new PQueue({ concurrency: 1 });

/** Its shaders take long to prepare, so it starts while the first tiles come. */
function painterNow() {
  if (!painter || painter.gl.isContextLost()) painter = new Painter();
  return painter;
}

const paint = once(async (x: number, y: number, least: number, ...operators: string[]) => {
  painterNow();
  const { meters, reach } = scaleOf(y);
  const [across, down] = [x, y].map((place) => around(place, reach, TILE_SIZE));
  const tiles: ReturnType<typeof loadRelief>[] = [];
  for (let row = down.first; row <= down.last; row++) {
    for (let column = across.first; column <= across.last; column++)
      tiles.push(loadRelief(modulo(column, TILES), row));
  }
  const [antennas, relief] = await Promise.all([
    antennasAround(x, y).then((all) => placesOf(all, least, operators)),
    Promise.all(tiles),
  ]);
  if (!antennas.length) return null;
  const corner = [across, down].map(({ start, first }) => start - first * TILE_SIZE) as [
    number,
    number,
  ];
  const painted = await painting.add(() =>
    painterNow().paint(
      { meters, relief, across: across.last - across.first + 1, corner },
      antennas,
    ),
  );
  return readRed(painted);
});

const api = {
  /**
   * Picture of where phones find one of these networks, or `null` when no antenna is near. It is
   * copied, so that it is still there when it is asked for again.
   */
  paint: (x: number, y: number, { least, operators }: Networks) => paint(x, y, least, ...operators),

  /** Chance to find one of these networks at a place, or `null` under the least one that is told. */
  async chance(place: LonLat, { least, operators }: Networks) {
    const {
      x,
      y,
      within: [across, down],
    } = tileAt(place, ZOOM);
    const picture = await paint(x, y, least, ...operators);
    const pixel = Math.floor(down * SIZE) * SIZE + Math.floor(across * SIZE);
    return picture && chanceAt(picture[pixel] / 255);
  },

  /**
   * Operators with antennas of these generations close enough to reach a place, those that have the
   * most first.
   */
  async listOperators(place: LonLat, least: number) {
    const {
      x,
      y,
      within: [across, down],
    } = tileAt(place, ZOOM);
    const [antennas, names] = await Promise.all([antennasAround(x, y), loadOperators()]);
    const reach = REACH / scaleOf(y).meters;
    const counts = new Map<string, number>();
    for (let i = 0; i < antennas.length; i += NUMBERS) {
      const [column, row, kind] = [antennas[i], antennas[i + 1], antennas[i + 2]];
      if (
        generationOf(kind) < least ||
        Math.hypot(column - across * WIDE, row - down * WIDE) > reach
      )
        continue;
      const name = names[operatorOf(kind)];
      counts.set(name, (counts.get(name) ?? 0) + 1);
    }
    return [...counts].sort(([, a], [, b]) => b - a).map(([name]) => name);
  },
};

export type ReceptionApi = typeof api;
expose(api);
