import { EARTH_RADIUS } from "@hikairn/engine";

/** Signal under which a call does not hold, in dBm. */
const HOLDS = -110;
/**
 * Real signals spread around the one worked out here, as rocks, woods and buildings are not known:
 * their standard deviation, in decibels.
 */
const SPREAD = 8;
/** Chances to find a network, each with how many deviations that takes, by a normal law. */
const CHANCES = [
  [0.5, 0],
  [0.7, 0.52],
  [0.9, 1.28],
] as const;
/** Signals between which the chance goes from the first to the last. */
export const [WORST, BEST] = [HOLDS, HOLDS + SPREAD * CHANCES[2][1]];
/** The same chances, each with its place between these two signals, from 0 to 1. */
export const SCALE = CHANCES.map(([chance, deviations]) => ({
  chance,
  at: deviations / CHANCES[2][1],
}));
/** Chance at a place between these two signals, or `null` under the first one. */
export function chanceAt(place: number) {
  if (place <= 0) return null;
  const next = Math.max(
    SCALE.findIndex(({ at }) => at >= place),
    1,
  );
  const [before, after] = [SCALE[next - 1], SCALE[next]];
  return (
    before.chance + ((after.chance - before.chance) * (place - before.at)) / (after.at - before.at)
  );
}

/** Wave of the network that carries furthest, 4G at 800 MHz, in meters. */
export const WAVE = 0.375;
/**
 * Power that an antenna sends toward the horizon, in the part of the signal that phones measure, in
 * dBm.
 */
const SENT = 31;
/**
 * Loss after a kilometer of flat open country, then each time that the distance is ten times
 * longer, in decibels: Hata's formula, for the heights below.
 */
const [FIRST_LOSS, MORE_LOSS] = [99.5, 36.4];
/** Heights of a usual mast and of a phone over the ground, in meters. */
export const MAST = 20;
export const HAND = 1.5;
/**
 * How far from their given place antennas usually are, in meters: compared with the official masts
 * of ten places in the Alps, half are within 430 m. What they give is spread as much, so it has no
 * sharp edge.
 */
export const UNSURE = 400;
/** Waves bend down a little in the air, as if the Earth were a third larger. */
export const BENT_RADIUS = (4 / 3) * EARTH_RADIUS;

/** Signal on flat open ground at one meter, then what each logarithm of the distance takes away. */
export const [AT_ONE_METER, FADING] = [SENT - FIRST_LOSS + 3 * MORE_LOSS, MORE_LOSS / Math.LN10];
/** Distance up to which a signal is better than this one on flat open ground, in meters. */
export const reachOf = (signal: number) => Math.exp((AT_ONE_METER - signal) / FADING);
/** Distance after which no chance counts. */
export const REACH = reachOf(WORST);
