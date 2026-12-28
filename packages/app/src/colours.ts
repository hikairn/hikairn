import { exposureAt, type Track } from "@rando/engine";

export type ColourMode = "grade" | "exposure" | "slope";

/** Gets darker with difficulty, so the order survives colour blindness and greyscale. */
export const ramp = ["#d9a200", "#dd7012", "#c93a28", "#932160", "#5a1a6b", "#24123a"];
export const unknownColour = "#7d858f";

/** Red, green and blue from 0 to 1. */
export const toRgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);

const SLOPE_LIMITS = [0.15, 0.3, 0.45];

export const slopeLevel = (slope: number) => SLOPE_LIMITS.filter((limit) => slope >= limit).length;

/** Step of the ramp for a segment, or -1 when unknown. */
export function levelAt(track: Track, segment: number, mode: ColourMode, distances: number[]): number {
  if (mode === "grade") return +track.grade[segment] - 1;
  if (mode === "exposure") return exposureAt(track, segment) ?? -1;
  const rise = Math.abs(track.points[segment + 1][2] - track.points[segment][2]);
  return slopeLevel(rise / (distances[segment + 1] - distances[segment] || 1));
}

export const colourOf = (level: number) => ramp[level] ?? unknownColour;
/** Text colour that stays readable on a step of the ramp. */
export const inkOn = (level: number) => (level === 0 || level === 1 ? "#1c1e1d" : "#ffffff");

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
