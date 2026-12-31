// Someone who falls from a trail, followed on the relief. Columns go right and rows go down, as on
// the map.

const TILE_BITS: i32 = 9;
const TILE: i32 = 1 << TILE_BITS;
const PIXELS: usize = <usize>TILE * TILE;
/** In place of the level of a pixel that nobody asked for yet. */
const UNASKED: u8 = 255;
/** In place of the first step of a fall that does not start. */
const NONE: i32 = -1;

/** The relief of a tile when it is there, or 0. It gives the place that `addTile` gave. */
// @ts-ignore: decorator
@external("env", "tileAt")
declare function tileAt(column: i32, row: i32): usize;

/**
 * Free falls that start the levels, in meters, and what friction takes from the height of a fall
 * for each meter that it crosses.
 */
let first: f32, second: f32, third: f32, last: f32, friction: f32;
export function setRules(from1: f32, from2: f32, from3: f32, from4: f32, lost: f32): void {
  first = from1;
  second = from2;
  third = from3;
  last = from4;
  friction = lost;
}

/**
 * Room for a tile: its heights, then the level and the first step of the falls that were followed
 * from its pixels.
 */
let end: usize = 0;
export function addTile(): usize {
  const at = end || (__heap_base + 15) & ~15;
  end = at + 6 * PIXELS;
  const missing = <i32>((end + 0xffff) >>> 16) - memory.size();
  if (missing > 0) memory.grow(missing);
  return at;
}
/** To call once the heights of a tile are written. */
export function clearFalls(tile: usize): void { memory.fill(tile + 4 * PIXELS, UNASKED, PIXELS); }

/** The tiles used last. A fall stays in four of them at most, even at a corner. */
const columns = memory.data<i32>([-1, -1, -1, -1]);
const rows = memory.data<i32>([-1, -1, -1, -1]);
const tiles = memory.data<usize>([0, 0, 0, 0]);
/** To call when the relief changes. No tile is that far west, even beside the one at 180 degrees. */
export function forgetTiles(): void { memory.fill(columns, 128, 16); }

// @ts-ignore: decorator
@inline
function tileOf(column: i32, row: i32): usize {
  const x = column >> TILE_BITS, y = row >> TILE_BITS;
  const at = <usize>((x & 1) | ((y & 1) << 1)) << 2;
  if (load<i32>(columns + at) != x || load<i32>(rows + at) != y) {
    store<usize>(tiles + at, tileAt(x, y));
    store<i32>(columns + at, x);
    store<i32>(rows + at, y);
  }
  return load<usize>(tiles + at);
}

// @ts-ignore: decorator
@inline
function placeIn(column: i32, row: i32): usize {
  return <usize>((row & (TILE - 1)) << TILE_BITS | (column & (TILE - 1)));
}

/** Height in meters, or NaN where the relief is not known. */
// @ts-ignore: decorator
@inline
function heightAt(column: i32, row: i32): f32 {
  const tile = tileOf(column, row);
  return tile ? load<f32>(tile + (placeIn(column, row) << 2)) : NaN;
}

/** The 8 steps to the pixels around, in turn. Those with an odd number are longer. */
const acrosses = memory.data<i8>([1, 1, 0, -1, -1, -1, 0, 1]);
const downs = memory.data<i8>([0, 1, 1, 1, 0, -1, -1, -1]);
// @ts-ignore: decorator
@inline
function acrossOf(step: i32): i32 { return load<i8>(acrosses + step); }
// @ts-ignore: decorator
@inline
function downOf(step: i32): i32 { return load<i8>(downs + step); }
// @ts-ignore: decorator
@inline
function lengthOf(step: i32): f32 { return step & 1 ? <f32>Math.SQRT2 : 1; }
/** The steps to try, straight ahead first, then those that turn the least. */
const turns = memory.data<i8>([0, 1, 7, 2, 6, 3, 5, 4]);
const ALL = 8;
/** Those that turn by 90 degrees at most, as a fall does not go back. */
const AHEAD = 5;

/** What the last fall did: its first step, and whether the relief is known until its end. */
let start: i32 = NONE;
let whole: bool = true;

/**
 * Follows a fall down the steepest way, and gives its level. Its energy is a height: it gains what
 * it goes down, loses what friction takes, and ends when nothing is left.
 */
function follow(column: i32, row: i32, pixel: f32): i32 {
  const lost = friction * pixel;
  let height = heightAt(column, row);
  let energy: f32 = 0, hardest: f32 = 0;
  let step = 0, tried = ALL;
  start = NONE;
  whole = true;
  while (hardest < last) {
    let most: f32 = -Infinity, next: f32 = 0;
    let best = 0;
    for (let turn = 0; turn < tried; turn++) {
      const way = (step + load<i8>(turns + turn)) & 7;
      const there = heightAt(column + acrossOf(way), row + downOf(way));
      if (isNaN(there)) {
        whole = false;
        return levelOf(hardest);
      }
      const slope = (height - there) / lengthOf(way);
      if (slope > most) {
        most = slope;
        best = way;
        next = there;
      }
    }
    energy += height - next - lost * lengthOf(best);
    if (energy <= 0) break;
    if (start == NONE) start = best;
    hardest = max(hardest, energy);
    column += acrossOf(best);
    row += downOf(best);
    height = next;
    step = best;
    tried = AHEAD;
  }
  return levelOf(hardest);
}

function levelOf(energy: f32): i32 {
  return i32(energy >= first) + i32(energy >= second) + i32(energy >= third) + i32(energy >= last);
}

/**
 * The worst levels of the last segment: on its left, on its right and on the very line, then
 * whether all of what could be fallen is known.
 */
export let left: i32 = 0;
export let right: i32 = 0;
export let mapped: i32 = 0;
export let known: bool = true;

/**
 * Looks at the falls from every pixel where a trail can be, along a short segment. Places and
 * `reach`, how far it can be from its line, are in pixels, which are so many meters wide.
 */
export function look(fromX: f64, fromY: f64, toX: f64, toY: f64, reach: f64, pixel: f32): void {
  left = right = mapped = 0;
  known = true;
  const alongX = toX - fromX, alongY = toY - fromY;
  const points = max(1, <i32>Math.ceil(Math.sqrt(alongX * alongX + alongY * alongY)));
  for (let i = 0; i < points; i++) {
    const share = (<f64>i + 0.5) / <f64>points;
    const x = fromX + alongX * share, y = fromY + alongY * share;
    const lastRow = <i32>Math.floor(y + reach), lastColumn = <i32>Math.floor(x + reach);
    for (let row = <i32>Math.floor(y - reach); row <= lastRow; row++)
      for (let column = <i32>Math.floor(x - reach); column <= lastColumn; column++) {
        const isLine = column == <i32>Math.floor(x) && row == <i32>Math.floor(y);
        const awayX = <f64>column + 0.5 - x, awayY = <f64>row + 0.5 - y;
        if (isLine || awayX * awayX + awayY * awayY <= reach * reach)
          fallFrom(column, row, pixel, isLine, alongX, alongY);
      }
  }
}

/** Counts the fall from a pixel, which is followed the first time only. */
function fallFrom(column: i32, row: i32, pixel: f32, isLine: bool, alongX: f64, alongY: f64): void {
  const tile = tileOf(column, row);
  if (!tile) {
    known = false;
    return;
  }
  const levels = tile + 4 * PIXELS + placeIn(column, row);
  let level = <i32>load<u8>(levels);
  let step = <i32>load<i8>(levels + PIXELS);
  if (level == UNASKED) {
    level = follow(column, row, pixel);
    step = start;
    // The relief that is missing may come later.
    if (!whole) known = false;
    else {
      store<u8>(levels, <u8>level);
      store<i8>(levels + PIXELS, <i8>step);
    }
  }
  if (step == NONE) return;
  if (isLine) mapped = max(mapped, level);
  // Above 0 on the right of the trail and below on the left. A fall straight ahead counts on both
  // sides.
  const side = alongX * <f64>downOf(step) - alongY * <f64>acrossOf(step);
  if (side >= 0) right = max(right, level);
  if (side <= 0) left = max(left, level);
}
