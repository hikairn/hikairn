import { mix, stepOf } from "./numbers.ts";
import type { Grid, Heights } from "./relief.ts";
import { pixelMeters, TILE_SIZE, tileOf, toTile } from "./tiles.ts";
import { type LonLat, middleOf } from "./track.ts";

/** Heights of free fall that start levels E1, E2, E3 and E4, in meters. Half of those who fall from 12 to 20 m die. */
export const FALLS = [2, 5, 15, 50] as const;
const HARDEST = FALLS[3];
/** Meters of height that friction takes from a fall for each meter it crosses, as for rocks on grass. A fall only starts on slopes over 31 degrees. */
const FRICTION = 0.6;
/** Possible error in the position of a mapped trail, in meters. */
const TRACK_ERROR = 5;
/** How far around a way the relief is loaded, in meters. A fall that goes further counts as at least what it was until there. */
export const EXPOSURE_MARGIN = 150;

/** A move to one of the 8 pixels around. Columns go right and rows go down, as on the map. */
interface Step {
  /** Its place in `STEPS`. */
  id: number;
  column: number;
  row: number;
  /** In pixels. */
  length: number;
  /** The steps that a fall can take after it. The same one comes first, to go straight on over flat ground. The others turn by 90 degrees at most. */
  next: Step[];
}
const AROUND = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]];
const STEPS = AROUND.map(([column, row], id): Step => ({ id, column, row, length: Math.hypot(column, row), next: [] }));
for (const step of STEPS) step.next = [step, ...STEPS.filter((other) => other !== step && other.column * step.column + other.row * step.row >= 0)];

/** What happens to someone who falls from a pixel. */
interface Fall {
  /** Exposure level, from 0 to 4. */
  level: number;
  /** Its first step. There is none where the ground stops it at once. */
  first?: Step;
  /** Whether the relief is known until its end. */
  whole: boolean;
}

/** The step that goes down the most for its length, or nothing where the relief is not known. */
function steepest(grid: Grid, column: number, row: number, height: number, steps: Step[]) {
  let best: Step | undefined;
  let most = -Infinity;
  for (const step of steps) {
    const next = grid.height(column + step.column, row + step.row);
    if (next === undefined) return undefined;
    const slope = (height - next) / step.length;
    if (slope > most) {
      most = slope;
      best = step;
    }
  }
  return best;
}

/** Follows a fall down the steepest way. Its energy is a height: it gains what it goes down, loses what friction takes, and ends when nothing is left. */
function follow(grid: Grid, column: number, row: number, pixel: number): Fall {
  let height = grid.height(column, row)!;
  let steps = STEPS;
  let energy = 0;
  let hardest = 0;
  let first: Step | undefined;
  let whole = true;
  while (hardest < HARDEST) {
    const step = steepest(grid, column, row, height, steps);
    if (!step) {
      whole = false;
      break;
    }
    column += step.column;
    row += step.row;
    const next = grid.height(column, row)!;
    energy += height - next - FRICTION * step.length * pixel;
    if (energy <= 0) break;
    first ??= step;
    hardest = Math.max(hardest, energy);
    height = next;
    steps = step.next;
  }
  return { level: stepOf(hardest, FALLS), first, whole };
}

/** Written in place of the level of a pixel that nobody asked for yet. */
const UNASKED = 255;
/** The falls from each pixel of a tile of relief that were followed until their end. */
class Falls {
  levels = new Uint8Array(TILE_SIZE ** 2).fill(UNASKED);
  /** The `id` of their first steps. */
  firsts = new Uint8Array(TILE_SIZE ** 2);
}
/** Trails ask for the same falls again and again. This keeps them as long as their relief. */
const known = new WeakMap<Float32Array, Falls>();

/** The fall from a pixel, followed the first time only. */
function fallFrom(grid: Grid, column: number, row: number, pixel: number): Fall {
  const tile = grid.tileAt(tileOf(column), tileOf(row));
  if (!tile) return { level: 0, whole: false };
  let falls = known.get(tile);
  if (!falls) known.set(tile, falls = new Falls());
  const at = (row % TILE_SIZE) * TILE_SIZE + (column % TILE_SIZE);
  if (falls.levels[at] !== UNASKED) return { level: falls.levels[at], first: STEPS[falls.firsts[at]], whole: true };

  const fall = follow(grid, column, row, pixel);
  // The relief that is missing may come later.
  if (fall.whole) {
    falls.levels[at] = fall.level;
    falls.firsts[at] = fall.first?.id ?? 0;
  }
  return fall;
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
  const points = Math.max(1, Math.ceil(Math.hypot(endX - startX, endY - startY)));

  const worst = { left: 0, right: 0, mapped: 0, whole: true };
  for (let i = 0; i < points; i++) {
    const x = mix(startX, endX, (i + 0.5) / points);
    const y = mix(startY, endY, (i + 0.5) / points);
    for (let row = Math.floor(y - reach); row <= y + reach; row++) for (let column = Math.floor(x - reach); column <= x + reach; column++) {
      const isLine = column === Math.floor(x) && row === Math.floor(y);
      const isNear = (column + 0.5 - x) ** 2 + (row + 0.5 - y) ** 2 <= reach ** 2;
      if (!isLine && !isNear) continue;
      const { level, first, whole } = fallFrom(grid, column, row, pixel);
      if (!whole) worst.whole = false;
      if (!first) continue;
      if (isLine) worst.mapped = Math.max(worst.mapped, level);
      // Above 0 on the right of the trail and below on the left. A fall straight ahead counts on both sides.
      const side = (endX - startX) * first.row - (endY - startY) * first.column;
      if (side >= 0) worst.right = Math.max(worst.right, level);
      if (side <= 0) worst.left = Math.max(worst.left, level);
    }
  }
  return worst;
}
