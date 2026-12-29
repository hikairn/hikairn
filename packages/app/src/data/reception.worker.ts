import { ANTENNAS, generationOf, operatorOf, OPERATORS, PAD, Painter, REACH, SIZE, ZOOM } from "@hikairn/coverage";
import { fromTile, type LonLat, modulo, squareOf, toTile, worldMetres } from "@hikairn/engine";
import { expose, transfer } from "comlink";
import type { Networks } from "../networks.ts";
import { find, findBitmap, getJson, once } from "./fetch.ts";
import { RELIEF_TILES, tileUrl } from "./sources.ts";

/** Tiles of relief that neighbouring pictures share. */
const KEPT = 48;
/** Pictures whose antennas are remembered, so that another choice of networks shows sooner. */
const PICTURES_KEPT = 12;

/** Pictures and files of antennas across the world. */
const PICTURES = 2 ** ZOOM;
const FILES = PICTURES / 2;

/** A tile of relief, or `null` at sea. Its colours are heights, so nothing may change them. */
const loadRelief = once(async (x: number, y: number) =>
  (y >= 0 && y < PICTURES ? findBitmap(tileUrl(RELIEF_TILES, ZOOM, x, y), { premultiplyAlpha: "none", colorSpaceConversion: "none" }) : null), KEPT);

const loadAntennas = once(async (x: number, y: number) => {
  const response = await find(location.origin + tileUrl(ANTENNAS, ZOOM - 1, x, y));
  return new Uint16Array(response ? await response.arrayBuffer() : []);
}, KEPT);

const loadOperators = once(() => getJson<string[]>(location.origin + OPERATORS));

interface Antenna {
  column: number;
  row: number;
  kind: number;
}

/** Metres across a pixel of a picture, then how many of them antennas reach. */
function scaleOf(y: number) {
  const metres = worldMetres(fromTile([0, y + 0.5], ZOOM)[1]) / PICTURES / SIZE;
  return { metres, reach: REACH / metres + PAD };
}

/** Antennas that reach a picture, by their column and row from its corner. Those of every file take turns, so that they stay mixed. */
const antennasAround = once(async (x: number, y: number) => {
  const { reach } = scaleOf(y);
  const [left, right] = [x - reach / SIZE, x + 1 + reach / SIZE].map((value) => Math.floor(value / 2));
  const [top, bottom] = [y - reach / SIZE, y + 1 + reach / SIZE].map((value) => Math.floor(value / 2));
  const files: Promise<{ west: number; north: number; antennas: Uint16Array }>[] = [];
  for (let column = left; column <= right; column++) {
    for (let row = Math.max(top, 0); row <= Math.min(bottom, FILES - 1); row++) {
      files.push(loadAntennas(modulo(column, FILES), row).then((antennas) => ({ west: (2 * column - x) * SIZE, north: (2 * row - y) * SIZE, antennas })));
    }
  }
  const loaded = await Promise.all(files);
  const found: Antenna[] = [];
  const near = (value: number) => value >= -reach && value < SIZE + reach;
  for (let i = 0; i < Math.max(...loaded.map(({ antennas }) => antennas.length)); i += 3) {
    for (const { west, north, antennas } of loaded) {
      const [column, row] = [west + antennas[i], north + antennas[i + 1]];
      if (near(column) && near(row)) found.push({ column, row, kind: antennas[i + 2] });
    }
  }
  return found;
}, PICTURES_KEPT);

/** Places of the antennas that count, one after the other. Several on the same pixel are worth one. */
async function placesOf(antennas: Antenna[], { least, operators }: Networks) {
  const names = operators.length ? await loadOperators() : [];
  const counts = ({ kind }: Antenna) => generationOf(kind) >= least && (!operators.length || operators.includes(names[operatorOf(kind)]));
  const places = new Map(antennas.filter(counts).map(({ column, row }) => [`${column}/${row}`, [column, row]]));
  return new Int16Array([...places.values()].flat());
}

let painter: Painter | undefined;
/** The painter has a single canvas, so pictures wait for each other. */
let last: Promise<unknown> = Promise.resolve();

const api = {
  /** Picture of where phones find one of these networks, or `null` when no antenna is near. */
  async paint(x: number, y: number, networks: Networks) {
    const { metres, reach } = scaleOf(y);
    const antennas = await placesOf(await antennasAround(x, y), networks);
    if (!antennas.length) return null;
    const around = Math.ceil(reach / SIZE);
    const relief = await Promise.all(squareOf(x - around, y - around, 2 * around + 1).map(([column, row]) => loadRelief(modulo(column, PICTURES), row)));
    const painted = last.then(() => {
      if (!painter || painter.gl.isContextLost()) painter = new Painter();
      return painter.paint({ metres, around, relief }, antennas);
    });
    last = painted.catch(() => {});
    const picture = await painted;
    return transfer(picture, [picture]);
  },

  /** Operators with antennas of these generations close enough to reach a place, those that have the most first. */
  async listOperators(place: LonLat, least: number) {
    const [across, down] = toTile(place, ZOOM);
    const [x, y] = [Math.floor(across), Math.floor(down)];
    const [antennas, names] = await Promise.all([antennasAround(x, y), loadOperators()]);
    const reach = REACH / scaleOf(y).metres;
    const counts = new Map<string, number>();
    for (const { column, row, kind } of antennas) {
      if (generationOf(kind) < least || Math.hypot(column - (across - x) * SIZE, row - (down - y) * SIZE) > reach) continue;
      const name = names[operatorOf(kind)];
      counts.set(name, (counts.get(name) ?? 0) + 1);
    }
    return [...counts].sort(([, a], [, b]) => b - a).map(([name]) => name);
  },
};

export type ReceptionApi = typeof api;
expose(api);
