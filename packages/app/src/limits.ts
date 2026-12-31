import { hoursOf, type Limits, type Summary } from "@hikairn/engine";

/** What hikes are chosen by. The distance is in meters and the duration in hours. */
export type Scale = keyof Limits | "distance" | "duration";
/** Least and most that are wanted, on each scale. */
export type Range = Record<Scale, [least: number, most: number]>;
/**
 * The ends of each scale. A range that goes up to one also lets through all that is beyond it, so
 * this one leaves nothing out.
 */
export const EVERYTHING: Range = {
  grade: [1, 6],
  exposure: [0, 4],
  distance: [0, 30_000],
  duration: [0, 12],
};
/** From a value that can be chosen to the next. Distances go by whole kilometers or miles. */
export const STEPS: Record<Exclude<Scale, "distance">, number> = {
  grade: 1,
  exposure: 1,
  duration: 0.5,
};
/** What suits most hikers, until the user says otherwise. */
export const USUAL: Range = { ...EVERYTHING, grade: [1, 3], exposure: [0, 3] };

/** The hardest levels, as easier passages never close a way. */
export const limitsOf = ({ grade, exposure }: Range): Limits => ({
  grade: grade[1],
  exposure: exposure[1],
});

/** Whether a value is more than what is wanted. */
export const isOver = (value: number, scale: Scale, range: Range) =>
  range[scale][1] < EVERYTHING[scale][1] && value > range[scale][1];
const isWithin = (value: number, scale: Scale, range: Range) =>
  !isOver(value, scale, range) &&
  (range[scale][0] === EVERYTHING[scale][0] || value >= range[scale][0]);
export const isEverything = (scale: Scale, range: Range) =>
  range[scale].every((end, i) => end === EVERYTHING[scale][i]);

/**
 * Whether a hike suits the user, as far as its sketch tells: its exposure is only known once it is
 * opened. One without any grade is left to the user.
 */
export const suits = (summary: Summary, range: Range, pace: number) =>
  (summary.grade.level === null || isWithin(summary.grade.level, "grade", range)) &&
  isWithin(summary.distance, "distance", range) &&
  isWithin(hoursOf(summary, pace), "duration", range);
