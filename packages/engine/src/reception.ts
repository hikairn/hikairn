import { EARTH_RADIUS } from "./relief.ts";

/** Signal under which a call does not hold, in dBm. */
const HOLDS = -110;
/** Real signals spread around the one worked out here, as rocks, woods and buildings are not known: their standard deviation, in decibels. */
const SPREAD = 8;
/** Chances to get a network, from the best, each with the signal that gives it, as precise as those of the map. A normal law gives how many deviations that takes. */
export const RECEPTION = [[0.9, 1.28], [0.7, 0.52], [0.5, 0]].map(([chance, deviations]) => ({ chance, signal: Math.fround(HOLDS + SPREAD * deviations) }));
const [BEST, WORST] = [RECEPTION[0].signal, RECEPTION.at(-1)!.signal];

/** Wave of the network that carries furthest, 4G at 800 MHz, in metres. */
const WAVE = 0.375;
/** Power that an antenna sends towards the horizon, in the part of the signal that phones measure, in dBm. */
const SENT = 31;
/** Loss after a kilometre of open country, then each time that the distance is ten times longer, in decibels: Hata's formula, for the heights below. */
const [FIRST_LOSS, MORE_LOSS] = [99.5, 36.4];
/** Heights of a usual mast and of a phone over the ground, in metres. */
const MAST = 20;
const HAND = 1.5;
/** Side of the squares whose weakest signal is remembered, in pixels. */
const BLOCK = 32;
/** Waves bend down a little in the air, as if the Earth were a third larger. */
const BENT_RADIUS = (4 / 3) * EARTH_RADIUS;

/** Signal in the open, by the logarithm of the distance in metres. */
const inTheOpen = (logarithm: number) => SENT - FIRST_LOSS - MORE_LOSS * (logarithm - 3);
/** Distance after which no chance counts, even in the open, in metres. */
export const REACH = 10 ** (3 + (SENT - FIRST_LOSS - WORST) / MORE_LOSS);

/** Loss over a crest, in decibels, by how far it stands into the way (ITU-R P.526, where 20 / ln 10 turns a logarithm into decibels). */
function crestLoss(into: number) {
  const over = into - 0.1;
  return into > -0.78 ? 6.9 + 8.686 * Math.log(Math.sqrt(over * over + 1) + over) : 0;
}

/** Heights in metres on a square grid, row by row, and metres between two of them. */
export interface Grid {
  heights: Float32Array;
  side: number;
  metres: number;
}

/**
 * Remembers the weakest signal of each square of a grid, to tell the antennas that would change nothing: in towns, most of them.
 * Signals only rise, so what is remembered is never too strong, and is only read again when it would let an antenna through.
 */
function weakestOf(levels: Float32Array, { side, metres }: Grid) {
  const across = Math.ceil(side / BLOCK);
  const weakest = new Float32Array(across * across).fill(-Infinity);
  const read = (column: number, row: number) => {
    let level = Infinity;
    for (let y = row * BLOCK; y < Math.min((row + 1) * BLOCK, side); y++) {
      for (let place = y * side + column * BLOCK; place < y * side + Math.min((column + 1) * BLOCK, side); place++) level = Math.min(level, levels[place]);
    }
    return (weakest[row * across + column] = level);
  };
  /** Squares that a reach covers along one axis, and pixels between a place and the nearest side of one. */
  const range = (at: number, reach: number) => [Math.max(Math.floor((at - reach) / BLOCK), 0), Math.min(Math.floor((at + reach) / BLOCK), across - 1)];
  const gap = (at: number, block: number) => Math.max(block * BLOCK - at, at - (block + 1) * BLOCK + 1, 0);
  /** Whether an antenna could improve something, even with nothing in its way. */
  return (x: number, y: number, reach: number) => {
    const [[left, right], [top, bottom]] = [range(x, reach), range(y, reach)];
    for (let row = top; row <= bottom; row++) {
      for (let column = left; column <= right; column++) {
        const open = Math.min(inTheOpen(Math.log10(Math.max(Math.hypot(gap(x, column), gap(y, row)), 1) * metres)), BEST);
        if (open >= WORST && open > weakest[row * across + column] && open > read(column, row)) return true;
      }
    }
    return false;
  };
}

/**
 * Signal on a grid, row by row, from the antennas on it. Under the worst of `RECEPTION`, it is not worked out. It is not told apart over the best.
 * Lines go from each antenna to everything around, and remember the crest that stands highest on their way.
 * The margin only serves to see what comes from outside: nothing is worked out there.
 */
export function receptionOn(grid: Grid, antennas: readonly (readonly [column: number, row: number])[], margin = 0): Float32Array {
  const { heights, side, metres } = grid;
  const levels = new Float32Array(side * side).fill(BEST);
  for (let row = margin; row < side - margin; row++) levels.fill(WORST - 1, row * side + margin, (row + 1) * side - margin);
  const adds = weakestOf(levels, grid);
  const reach = Math.ceil(REACH / metres);
  // The lines are the same around every antenna: what each of their steps needs is worked out once.
  const lines = Array.from({ length: 2 * reach }, (_, i) => i - reach).flatMap((i) => [[i, -reach], [reach, i], [-i, reach], [-reach, -i]]);
  const [across, down] = [new Int16Array(lines.length * reach), new Int16Array(lines.length * reach)];
  const [away, drop, open] = [across, across, across].map(({ length }) => new Float32Array(length));
  lines.forEach(([column, row], line) => {
    for (let i = 0; i < reach; i++) {
      const [at, part] = [line * reach + i, (i + 1) / reach];
      across[at] = Math.round(column * part);
      down[at] = Math.round(row * part);
      away[at] = Math.hypot(column, row) * part * metres;
      drop[at] = away[at] ** 2 / (2 * BENT_RADIUS);
      open[at] = inTheOpen(Math.log10(away[at]));
    }
  });

  for (const antenna of antennas) {
    const [column, row] = antenna.map(Math.floor);
    if (!adds(column, row, reach)) continue;
    const top = heights[row * side + column] + MAST;
    for (let line = 0; line < lines.length; line++) {
      // Past the last place that could improve, a line has nothing left to say.
      let last = (line + 1) * reach - 1;
      for (; last >= line * reach; last--) {
        const [x, y] = [column + across[last], row + down[last]];
        if (x >= 0 && y >= 0 && x < side && y < side && open[last] >= WORST && open[last] > levels[y * side + x] && levels[y * side + x] < BEST) break;
      }
      /** Slope of the line that touches the highest crest so far, and how far that one is. */
      let crest = -Infinity;
      let crestAway = 0;
      for (let at = line * reach; at <= last; at++) {
        const place = (row + down[at]) * side + column + across[at];
        const far = away[at];
        const ground = heights[place] - drop[at] - top;
        if (levels[place] < BEST && open[at] > levels[place]) {
          const into = crestAway ? (crest - (ground + HAND) / far) * Math.sqrt((2 * far * crestAway) / (WAVE * (far - crestAway))) : -1;
          const level = Math.min(open[at] - crestLoss(into), BEST);
          if (level > levels[place]) levels[place] = level;
        }
        if (ground > crest * far) {
          crest = ground / far;
          crestAway = far;
        }
      }
    }
  }
  return levels;
}
