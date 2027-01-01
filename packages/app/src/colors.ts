import { clamp, exposureAt, levelIn, radians, stepOf, type Track } from "@hikairn/engine";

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
 * Lightness and strength of what the weather paints on each map. They are far from its ground, and
 * a layer comes from nothing to them, so that it changes evenly for the eye. `soft` is for what is
 * common and harmless. `middle` is for a temperature that is neither cold nor hot, and `end` for
 * one that is.
 */
const PAINTS = {
  light: { full: [0.38, 0.13], soft: [0.7, 0.03], middle: [0.8, 0.14], end: [0.5, 0.15] },
  dark: { full: [0.76, 0.11], soft: [0.66, 0.02], middle: [0.58, 0.12], end: [0.8, 0.12] },
  // Photos are dark too.
  satellite: { full: [0.88, 0.1], soft: [0.66, 0.02], middle: [0.56, 0.12], end: [0.8, 0.12] },
} as const;
/** How much of the ground is hidden by the last value of a layer, then by what always shows. */
const [MOST, ALWAYS] = [0.85, 0.65];
export type Ground = keyof typeof PAINTS;
/** Colors from the first value to the last, each with how much of the ground it hides. */
type Four<Value> = readonly [Value, Value, Value, Value];
export type Inks = Four<string>;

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

const withAlpha = (color: string, alpha: number) =>
  color +
  Math.round(255 * alpha)
    .toString(16)
    .padStart(2, "0");

/** What comes from nothing, by its hues. */
const growing =
  (hues: Four<number>, paint: "full" | "soft" = "full") =>
  (ground: Ground) => {
    const [lightness, strength] = PAINTS[ground][paint];
    return hues.map((hue, i) =>
      withAlpha(colorAt(lightness, strength, hue), (MOST * i) / (hues.length - 1)),
    ) as unknown as Inks;
  };

export const snowInks = growing([240, 245, 255, 265]);
export const rainInks = growing([213, 224, 245, 261]);
/** What falls as snow, among the rain. Nearer to purple, some could not tell them apart. */
export const flakeInks = growing([340, 342, 342, 338]);
/** Far from the colors of the trails. */
export const gustInks = growing([153, 168, 190, 235]);
export const cloudInks = growing([256, 256, 256, 256], "soft");
export const stormInks = growing([352, 355, 356, 347]);
/** From the cold to the heat. */
export const warmthInks = (ground: Ground) => {
  const { middle, end } = PAINTS[ground];
  return (
    [
      [end, 264],
      [middle, 228],
      [middle, 76],
      [end, 28],
    ] as const
  ).map(([[lightness, strength], hue]) =>
    withAlpha(colorAt(lightness, strength, hue), ALWAYS),
  ) as unknown as Inks;
};
/**
 * Of steep slopes, each from an angle of the French and Swiss maps. Each is much darker than the
 * one before, for all eyes.
 */
export const SLOPE_INKS = ["#ffe894", "#e6ab58", "#b8452c", "#641a18"].map((color) =>
  withAlpha(color, ALWAYS),
) as unknown as Inks;
/** Where nobody knows the forecast. */
export const UNKNOWN_INK = withAlpha(unknownColor, ALWAYS);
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
