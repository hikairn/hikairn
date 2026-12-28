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
/** Loss after a kilometre of open country, then each time that the distance is ten times longer, in decibels: Hata's formula, for a mast of 30 m. */
const [FIRST_LOSS, MORE_LOSS] = [96.7, 35.2];
/** Heights of a usual mast and of a phone over the ground, in metres. */
const MAST = 20;
const HAND = 1.5;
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

/** Squares that are looked at together, to leave out the antennas that cannot add anything. */
const BLOCK = 32;

/**
 * Signal on a square in the middle of a grid, row by row, from the antennas on this grid. Under the worst of `RECEPTION`, it is not worked out. It is not told apart over the best of `RECEPTION`.
 * A line goes from each antenna to each pixel around the square, and remembers the crest that stands highest on its way.
 */
export function receptionOn({ heights, side, metres }: Grid, antennas: readonly (readonly [column: number, row: number])[], size: number): Float32Array {
  const levels = new Float32Array(size * size).fill(WORST - 1);
  const start = (side - size) / 2;
  const reach = REACH / metres;
  const blocks = Math.ceil(size / BLOCK);
  const lowest = new Float32Array(blocks * blocks).fill(WORST - 1);
  /** Logarithms of the numbers of steps. */
  const logarithms = Float64Array.from({ length: side + 1 }, (_, i) => Math.log10(i));
  const ends = Array.from({ length: size }, (_, i) => [[i, 0], [i, size - 1], [0, i], [size - 1, i]]).flat();

  const mayAdd = (column: number, row: number) => lowest.some((level, i) => {
    const [left, top] = [start + (i % blocks) * BLOCK, start + Math.floor(i / blocks) * BLOCK];
    const away = Math.hypot(Math.max(left - column, 0, column - left - BLOCK), Math.max(top - row, 0, row - top - BLOCK));
    return away < reach && level < Math.min(inTheOpen(Math.log10(Math.max(away * metres, 1))), BEST);
  });
  const lookAgain = () => {
    lowest.fill(Infinity);
    for (let row = 0, i = 0; row < size; row++) {
      const line = Math.floor(row / BLOCK) * blocks;
      for (let column = 0; column < size; column++, i++) {
        const block = line + ((column / BLOCK) | 0);
        if (levels[i] < lowest[block]) lowest[block] = levels[i];
      }
    }
  };

  for (const [column, row] of antennas) {
    if (!mayAdd(column, row)) continue;
    const top = heights[Math.floor(row) * side + Math.floor(column)] + MAST;
    for (const [endColumn, endRow] of ends) {
      const across = start + endColumn + 0.5 - column;
      const down = start + endRow + 0.5 - row;
      const steps = Math.ceil(Math.max(Math.abs(across), Math.abs(down)));
      const step = (Math.hypot(across, down) / steps) * metres;
      const stepLogarithm = Math.log10(step);
      const last = Math.min(steps, REACH / step);
      /** Slope of the line that touches the highest crest so far, and how far that one is. */
      let crest = -Infinity;
      let crestAway = 0;
      for (let i = 1; i <= last; i++) {
        const x = (column + (across * i) / steps) | 0;
        const y = (row + (down * i) / steps) | 0;
        const away = i * step;
        const ground = heights[y * side + x] - (away * away) / (2 * BENT_RADIUS) - top;
        const left = x - start;
        const upper = y - start;
        if (left >= 0 && upper >= 0 && left < size && upper < size) {
          const at = upper * size + left;
          const open = inTheOpen(logarithms[i] + stepLogarithm);
          if (levels[at] < BEST && open > levels[at]) {
            const into = crestAway ? (crest - (ground + HAND) / away) * crestAway * Math.sqrt((2 * away) / (WAVE * crestAway * (away - crestAway))) : -1;
            const level = Math.min(open - crestLoss(into), BEST);
            if (level > levels[at]) levels[at] = level;
          }
        }
        if (ground > crest * away) {
          crest = ground / away;
          crestAway = away;
        }
      }
    }
    lookAgain();
  }
  return levels;
}
