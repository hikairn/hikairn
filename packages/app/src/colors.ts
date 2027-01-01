import { clamp, exposureAt, levelIn, mix, radians, stepOf, type Track } from "@hikairn/engine";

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
 * How light, then how strong the colors of everything painted on the ground are, from the least to
 * the most. Each layer only chooses its hues, so that they all look as strong.
 */
const SHADES = [
  [0.93, 0.04],
  [0.76, 0.11],
  [0.56, 0.15],
  [0.36, 0.12],
] as const;
type Four<Value> = readonly [Value, Value, Value, Value];

/** A color of the OKLCH space, whose lightness is that which eyes see: https://oklch.com. */
function colorAt(lightness: number, strength: number, hue: number) {
  const [a, b] = [strength * Math.cos(radians(hue)), strength * Math.sin(radians(hue))];
  const [l, m, s] = [
    lightness + 0.3963377774 * a + 0.2158037573 * b,
    lightness - 0.1055613458 * a - 0.0638541728 * b,
    lightness - 0.0894841775 * a - 1.291485548 * b,
  ].map((part) => part ** 3);
  const channels = [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ].map((part) => {
    const light = clamp(part);
    const channel = light <= 0.0031308 ? 12.92 * light : 1.055 * light ** (1 / 2.4) - 0.055;
    return Math.round(255 * channel)
      .toString(16)
      .padStart(2, "0");
  });
  return `#${channels.join("")}`;
}

/** Colors from some hues, each one at its shade or between two of them. */
const inksOf = (hues: Four<number>, shades: Four<number> = [0, 1, 2, 3], strength = 1) =>
  hues.map((hue, i) => {
    const shade = Math.min(Math.floor(shades[i]), SHADES.length - 2);
    const [lightness, full] = [0, 1].map((part) =>
      mix(SHADES[shade][part], SHADES[shade + 1][part], shades[i] - shade),
    );
    return colorAt(lightness, full * strength, hue);
  }) as unknown as Four<string>;

export const SNOW_INKS = inksOf([240, 245, 255, 265]);
export const RAIN_INKS = inksOf([213, 224, 245, 261]);
/** What falls as snow, among the rain. Nearer to purple, some could not tell them apart. */
export const FLAKE_INKS = inksOf([340, 342, 342, 338]);
/** Far from the colors of the trails. */
export const GUST_INKS = inksOf([153, 168, 190, 235]);
/** Dark from the start, as what they hide already goes from nothing to a whole sky. */
export const CLOUD_INKS = inksOf([256, 256, 256, 256], [1.2, 1.5, 1.8, 2.1], 0.15);
export const STORM_INKS = inksOf([352, 355, 356, 347]);
/** From the cold to the heat, which both get stronger away from the middle. */
export const WARMTH_INKS = inksOf([264, 228, 76, 28], [2.4, 0.7, 0.7, 2.4]);
/** Of steep slopes, each from an angle of the French and Swiss maps. */
export const SLOPE_INKS = inksOf([95, 74, 34, 26]);
/** Color of the phone reception, whose strength alone changes. */
export const RECEPTION_COLOR = "#4678eb";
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
