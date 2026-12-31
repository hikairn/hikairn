import { exposureAt, stepOf, type Track } from "@hikairn/engine";

export type ColorMode = "grade" | "exposure" | "slope";

/** Gets darker with difficulty, so the order survives color blindness and grayscale. */
export const ramp = ["#d9a200", "#dd7012", "#c93a28", "#932160", "#5a1a6b", "#24123a"];
export const unknownColor = "#7d858f";
/** Step after the ramp, for ways where one may not walk. */
export const CLOSED = ramp.length;
/** For what is drawn on the map at any time of the day, one on the other. */
export const [INK, PAPER] = ["#1c1e1d", "#ffffff"];
/** What belongs to the user: what was walked, and where the phone points to. */
export const OWN_COLOR = "#1476ff";
/** Colors of the snow, from the least to the most. */
export const SNOW_INKS = ["#f0f9ff", "#b4dcf8", "#5b9ce3", "#2348a5"] as const;
/** Colors of the rain, then of what falls as snow, from the least to the most. */
export const RAIN_INKS = ["#c4ecf5", "#54b9dc", "#1c74bd", "#163a7d"] as const;
export const FLAKE_INKS = ["#f1dcf6", "#d093de", "#9a4db5", "#582078"] as const;
/** Colors of the gusts, far from those of the trails. */
export const GUST_INKS = ["#d5f2dc", "#69c6a4", "#1b8584", "#123f5c"] as const;
/** Color of the phone reception, whose strength alone changes. */
export const RECEPTION_COLOR = "#4678eb";
/** Colors of steep slopes, from the least to the most, as on the maps of the French and Swiss services. */
export const SLOPE_INKS = ["#ffe14d", "#ff9a2e", "#e5383b", "#8e3fa8"] as const;
/** Steps of the ramp that are too light for a white text. */
const LIGHT_STEPS = 2;

/** Slopes from which each step after the first one starts. */
export const SLOPE_LIMITS = [0.15, 0.3, 0.45];

/** Step of the ramp for a segment, or -1 when unknown. */
export function levelAt(track: Track, segment: number, mode: ColorMode, distances: number[]): number {
  if (mode === "grade") return +track.grade[segment] - 1;
  if (mode === "exposure") return exposureAt(track, segment) ?? -1;
  const rise = Math.abs(track.points[segment + 1][2] - track.points[segment][2]);
  return stepOf(rise / (distances[segment + 1] - distances[segment] || 1), SLOPE_LIMITS);
}

export const colorOf = (level: number) => (level === CLOSED ? INK : ramp[level] ?? unknownColor);
/** Colors by step, from the unknown one to that of closed ways. */
export const COLORS = [unknownColor, ...ramp, INK];
/** Text color that stays readable on a step of the ramp. */
export const inkOn = (level: number) => (level >= 0 && level < LIGHT_STEPS ? INK : PAPER);

/** Groups consecutive segments that share the same key. */
export function runs<Key>(count: number, keyAt: (segment: number) => Key): { from: number; to: number; key: Key }[] {
  const result: { from: number; to: number; key: Key }[] = [];
  for (let i = 0; i < count; i++) {
    const key = keyAt(i);
    const last = result.at(-1);
    if (last?.key === key) last.to = i + 1;
    else result.push({ from: i, to: i + 1, key });
  }
  return result;
}
