import { exposureAt, levelIn, stepOf, type Track } from "@hikairn/engine";
import { INKS } from "@hikairn/engine/scene/source";
import {
  type Color,
  converter,
  formatHex8,
  interpolate,
  modeOklab,
  modeOklch,
  modeRgb,
  useMode,
} from "culori/fn";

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

/**
 * Lightness and strength of what is laid on each map, far from its ground to be seen. `soft` is for
 * what is common and harmless, and shows on the sea too.
 */
const PAINTS = {
  light: { full: [0.38, 0.13], soft: [0.9, 0.01] },
  dark: { full: [0.76, 0.11], soft: [0.66, 0.02] },
  // Photos are dark too.
  satellite: { full: [0.88, 0.1], soft: [0.66, 0.02] },
} as const;
export type Ground = keyof typeof PAINTS;
type Paint = keyof (typeof PAINTS)[Ground];
/** How much of the ground a scale hides where it is the strongest, then what never lets it show. */
const [MOST, ALWAYS] = [0.85, 0.65];

for (const mode of [modeRgb, modeOklab, modeOklch]) useMode(mode);
const toOklab = converter("oklab");
/**
 * Colors of a scale on a map, from its start to its end. It goes through some stops: a place from 0
 * to 1, a hue or a color, then how much of the ground it hides there.
 */
const scaleOf =
  (
    stops: readonly (readonly [at: number, paint: number | string, hides: number])[],
    paint: Paint = "full",
  ) =>
  (ground: Ground): string[] => {
    const [l, c] = PAINTS[ground][paint];
    const colorAt = interpolate(
      stops.map(([at, color, alpha]): [Color, number] => [
        {
          ...toOklab(typeof color === "string" ? color : { mode: "oklch", l, c, h: color })!,
          alpha,
        },
        at,
      ]),
      "oklab",
    );
    return Array.from({ length: INKS }, (_, i) => formatHex8(colorAt(i / (INKS - 1))));
  };

/**
 * What is laid on the map, by hues of the OKLCH space: https://oklch.com. What comes from nothing
 * hides the ground evenly more, for it to change evenly for the eye.
 */
export const SCALES = {
  rain: scaleOf([
    [0, 250, 0],
    [1, 250, MOST],
  ]),
  /** What falls as snow, among the rain. Nearer to purple, some could not tell them apart. */
  flakes: scaleOf([
    [0, 340, 0],
    [1, 340, MOST],
  ]),
  storms: scaleOf([
    [0, 353, 0],
    [1, 353, MOST],
  ]),
  /** From the cold to the heat, through what is mild. */
  temperature: scaleOf([
    [0, 264, MOST],
    [0.5, 150, 0.3],
    [1, 28, MOST],
  ]),
  clouds: scaleOf(
    [
      [0, 256, 0],
      [1, 256, MOST],
    ],
    "soft",
  ),
  /** Far from the colors of the trails. */
  gusts: scaleOf([
    [0, "#4fb096", 0],
    [0.5, "#2f9a8c", 0.75],
    [1, "#123f5c", MOST],
  ]),
  snow: scaleOf([
    [0, 260, 0],
    [1, 260, MOST],
  ]),
  /** Of steep slopes, as on the French and Swiss maps, which people know. */
  slopes: scaleOf([
    [0, "#ffe894", ALWAYS],
    [1 / 3, "#e6ab58", ALWAYS],
    [2 / 3, "#b8452c", ALWAYS],
    [1, "#641a18", ALWAYS],
  ]),
};
/** Where nobody knows the forecast. */
export const UNKNOWN_INK = formatHex8({ ...toOklab(unknownColor)!, alpha: ALWAYS });
/** Color of the phone reception, and how much of the ground it hides where phones find the most. */
export const RECEPTION = { color: "#4678eb", most: 0.28 };
/** Steps of the ramp that are too light for a white text. */
const LIGHT_STEPS = 2;

/** Slopes from which each step after the first one starts. */
export const SLOPE_LIMITS = [0.15, 0.3, 0.45];

/** Step of the ramp for a segment, or -1 when unknown. */
export function levelAt(
  track: Track,
  segment: number,
  mode: ColorMode,
  distances: number[],
): number {
  if (mode === "grade") return (levelIn(track.grade, segment) ?? 0) - 1;
  if (mode === "exposure") return exposureAt(track, segment) ?? -1;
  const rise = Math.abs(track.points[segment + 1][2] - track.points[segment][2]);
  return stepOf(rise / (distances[segment + 1] - distances[segment] || 1), SLOPE_LIMITS);
}

export const colorOf = (level: number) => (level === CLOSED ? INK : (ramp[level] ?? unknownColor));
const TRAILS = "trail/";
/** Name of a step among what the map leaves out. Closed ways are the same whatever colors tell. */
export const nameOfStep = (mode: ColorMode, step: number) =>
  TRAILS + (step === CLOSED ? "closed" : `${mode}/${step}`);
/** Whether such a name is that of a sign, which MapLibre draws. */
export const isSign = (name: string) => !name.startsWith(TRAILS);
/** Colors by step, from the unknown one to that of closed ways. */
export const COLORS = [unknownColor, ...ramp, INK];
/** Text color that stays readable on a step of the ramp. */
export const inkOn = (level: number) => (level >= 0 && level < LIGHT_STEPS ? INK : PAPER);
