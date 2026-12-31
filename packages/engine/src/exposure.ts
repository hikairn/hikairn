import { stepOf } from "./numbers.ts";
import type { Grid, Heights } from "./relief.ts";
import { pixelMeters, TILE_SIZE, tileOf, toTile } from "./tiles.ts";
import { type LonLat, middleOf } from "./track.ts";

/** Heights of free fall that start levels E1, E2, E3 and E4, in meters. Half of those who fall from 12 to 20 m die. */
export const FALLS = [2, 5, 15, 50] as const;
/** Height that friction takes from a fall for each meter that it crosses, as for rocks on grass. One only slides where the slope is steeper, from 31 degrees. */
const FRICTION = 0.6;
/** Possible error in the position of a mapped trail, in meters. */
const TRACK_ERROR = 5;
/** How far around a way the relief is loaded, in meters. A fall that goes further counts as at least what it was until there. */
export const EXPOSURE_MARGIN = 150;

/** Columns and rows from a pixel to those around it, in turn, then how far they are, in pixels, and where they are in a tile. */
const AROUND = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]] as const;
const AWAY = AROUND.map(([column, row]) => Math.hypot(column, row));
const BESIDE = AROUND.map(([column, row]) => row * TILE_SIZE + column);
/** From each place of `AROUND`, all of them: straight ahead comes first, then what turns the least. The last ones go back. */
const TURNS = AROUND.map((_, heading) => [0, 1, 7, 2, 6, 3, 5, 4].map((turn) => (heading + turn) % AROUND.length));
/** How many of them a fall can take once it has started, as it does not go back. */
const AHEAD = 5;
const [WORST] = FALLS.slice(-1);

/** What a fall would do: its level, from 0 to 4, and which of the pixels around it first goes to, or -1 when it does not start. */
const pack = (level: number, toward: number) => 1 + (toward + 1) * (FALLS.length + 1) + level;
const levelOf = (fall: number) => (fall - 1) % (FALLS.length + 1);
const towardOf = (fall: number) => Math.floor((fall - 1) / (FALLS.length + 1)) - 1;

/** Falls from the pixels of each tile of relief, packed, or 0 as long as nobody asked. Each is only worked out once. */
const known = new WeakMap<Float32Array, Uint8Array>();
function fallsOn(tile: Float32Array) {
  let falls = known.get(tile);
  if (!falls) known.set(tile, falls = new Uint8Array(tile.length));
  return falls;
}

/** Follows a fall down the steepest way ahead. It gains what it goes down, loses to friction, and ends once nothing is left, even on flat ground. */
function follow(grid: Grid, column: number, row: number, pixel: number) {
  let energy = 0;
  let impact = 0;
  let toward = -1;
  let whole = true;
  /** Which way it goes, as a place in `AROUND`. */
  let heading = 0;
  let turns: number = AROUND.length;
  while (impact < WORST) {
    const tile = grid.tileAt(tileOf(column), tileOf(row));
    if (!tile) break;
    const x = column % TILE_SIZE;
    const y = row % TILE_SIZE;
    const at = y * TILE_SIZE + x;
    const height = tile[at];
    const isInside = x > 0 && y > 0 && x < TILE_SIZE - 1 && y < TILE_SIZE - 1;
    const ahead = TURNS[heading];
    let steepest = -Infinity;
    let next = 0;
    for (let turn = 0; turn < turns; turn++) {
      const i = ahead[turn];
      const slope = (height - (isInside ? tile[at + BESIDE[i]] : grid.height(column + AROUND[i][0], row + AROUND[i][1]) ?? NaN)) / AWAY[i];
      if (slope > steepest) {
        steepest = slope;
        next = i;
      } else if (slope !== slope) whole = false;
    }
    if (!whole) break;
    energy += (steepest - FRICTION * pixel) * AWAY[next];
    if (energy <= 0) break;
    if (toward < 0) toward = next;
    if (energy > impact) impact = energy;
    column += AROUND[next][0];
    row += AROUND[next][1];
    heading = next;
    turns = AHEAD;
  }
  return { fall: pack(stepOf(impact, FALLS), toward), whole: whole || impact >= WORST };
}

interface Exposure {
  /** Levels on each side of who walks there, wherever the trail really is, then on the very line. */
  left: number;
  right: number;
  mapped: number;
  /** Whether all of what could be fallen is known. */
  whole: boolean;
}

/** Worst exposure along a short segment: that of every pixel where the trail can be. */
export function exposureAlong(heights: Heights, from: LonLat, to: LonLat): Exposure {
  const middle = middleOf(from, to);
  const grid = heights.gridAt(middle);
  if (!grid) return { left: 0, right: 0, mapped: 0, whole: false };
  const pixel = pixelMeters(middle[1], grid.zoom);
  const reach = TRACK_ERROR / pixel;
  const [[startX, startY], [endX, endY]] = [from, to].map((point) => toTile(point, grid.zoom).map((place) => place * TILE_SIZE));
  const [alongX, alongY] = [endX - startX, endY - startY];
  const pixels = Math.max(1, Math.ceil(Math.hypot(alongX, alongY)));
  let [left, right, mapped, whole] = [0, 0, 0, true];
  let tile: Float32Array | undefined;
  let falls: Uint8Array | undefined;
  for (let i = 0; i < pixels; i++) {
    const x = startX + (alongX * (i + 0.5)) / pixels;
    const y = startY + (alongY * (i + 0.5)) / pixels;
    for (let row = Math.floor(y - reach); row <= y + reach; row++) for (let column = Math.floor(x - reach); column <= x + reach; column++) {
      const isLine = row === Math.floor(y) && column === Math.floor(x);
      if (!isLine && (column + 0.5 - x) ** 2 + (row + 0.5 - y) ** 2 > reach ** 2) continue;
      const here = grid.tileAt(tileOf(column), tileOf(row));
      if (here !== tile) {
        tile = here;
        falls = here && fallsOn(here);
      }
      if (!falls) {
        whole = false;
        continue;
      }
      const at = (row % TILE_SIZE) * TILE_SIZE + (column % TILE_SIZE);
      let fall = falls[at];
      if (!fall) {
        const found = follow(grid, column, row, pixel);
        fall = found.fall;
        // One that is cut is asked again, as the rest of its way may come.
        if (found.whole) falls[at] = fall;
        else whole = false;
      }
      const level = levelOf(fall);
      if (!level) continue;
      if (isLine) mapped = Math.max(mapped, level);
      // Rows go down the map, so what turns clockwise goes to the right. A fall straight ahead counts on both sides.
      const toward = AROUND[towardOf(fall)];
      const turn = alongX * toward[1] - alongY * toward[0];
      if (turn >= 0) right = Math.max(right, level);
      if (turn <= 0) left = Math.max(left, level);
    }
  }
  return { left, right, mapped, whole };
}
