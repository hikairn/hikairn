import type { ForecastSource, Four } from "@hikairn/engine/scene";
import { FORECAST_ZOOM, type LayerName, LAYERS, SAMPLES, SNOW_COVER } from "@hikairn/forecast";
import {
  CLOUD_INKS,
  FLAKE_INKS,
  GUST_INKS,
  RAIN_INKS,
  SLOPE_INKS,
  SNOW_INKS,
  STORM_INKS,
  unknownColor,
  WARMTH_INKS,
} from "../colors.ts";
import { workshop } from "../data/workshop.ts";
import type { formatter, Strings } from "../i18n.ts";

/** Meters of fresh snow for each mm of water, as forecasters usually count. */
export const FRESH = 0.01;

type Format = ReturnType<typeof formatter>;
const PERCENT = { size: 1, unit: "%" };

/** How many units of the layer one of another measure holds, or how it is turned into it. */
export interface Measure {
  size?: number;
  convert?: (value: number) => number;
  unit: string;
  digits?: number;
}

/** All that the app says and shows of a layer. */
interface Look extends Pick<ForecastSource, "inks" | "frozen" | "even" | "onLand"> {
  /** Whether it shows at any value, and does not come from nothing at the first one. */
  always?: true;
  name: (t: Strings) => string;
  /** What its value at a point is called, when it has a name of its own. */
  figure?: (t: Strings) => string;
  /** Values written under the colors, from the one where they start to the one where they end. */
  marks: number[];
  /** What they are written in, unless they are named. */
  measure?: (measures: Format["measures"]) => Measure;
  /** What each one means, for what has no measure that people know. */
  names?: (t: Strings) => Strings["risks"];
  /** Writes its value at a point, where it may fall as snow. */
  write: (value: number, format: Format, falls: boolean, t: Strings) => string;
  /** Whether to warn of avalanches, and to show the slopes where they start. */
  avalanches?: true;
}

/**
 * What storms can take from the air, in J for each square meter, from a low risk to the highest. We
 * chose these, as no service gives any.
 */
const STORMS = [200, 1000, 5000, 25_000];

/**
 * The layers, in the order that the user chooses from. Snow goes from 5 cm to 4 m, as on the maps
 * of the Swiss service. Gusts show from 30 km/h.
 */
export const LOOKS: Record<LayerName, Look> = {
  rain: {
    name: (t) => t.rain,
    figure: (t) => t.fall,
    inks: RAIN_INKS,
    frozen: FLAKE_INKS,
    marks: [0.5, 2, 5, 10, 30],
    measure: ({ rain }) => rain,
    write: (value, { measure, measures }, falls) => {
      // Next to nothing is worth one more digit.
      const more = Number(value < 1);
      return falls
        ? measure("snow", value * FRESH, more)
        : measure("rain", value, measures.rain.digits - 1 + more);
    },
  },
  storms: {
    name: (t) => t.storms,
    figure: (t) => t.stormRisk,
    inks: STORM_INKS,
    marks: STORMS,
    names: (t) => t.risks,
    write: (value, _, __, t) =>
      [t.noRisk, ...t.risks][STORMS.filter((mark) => value >= mark).length],
  },
  temperature: {
    name: (t) => t.temperature,
    inks: WARMTH_INKS,
    even: true,
    always: true,
    marks: [-20, 0, 10, 20, 30, 40],
    measure: ({ degrees, toDegrees }) => ({ unit: degrees, convert: toDegrees }),
    write: (value, { number, measures: { degrees, toDegrees } }) =>
      `${number(toDegrees(value))} ${degrees}`,
  },
  clouds: {
    name: (t) => t.clouds,
    inks: CLOUD_INKS,
    even: true,
    marks: [0, 25, 50, 75, 100],
    measure: () => PERCENT,
    write: (value, { percent }) => percent(value / 100),
  },
  gusts: {
    name: (t) => t.gusts,
    inks: GUST_INKS,
    marks: [30, 45, 60, 80, 120],
    measure: ({ speed }) => speed,
    write: (value, { measure }) => measure("speed", value),
  },
  snow: {
    name: (t) => t.snowCover,
    inks: SNOW_INKS,
    onLand: true,
    marks: [SNOW_COVER, 0.2, 0.5, 1, 4],
    measure: ({ snow }) => snow,
    write: (value, { measure }) => measure("snow", value),
    avalanches: true,
  },
};
export const endsOf = (layer: LayerName): [first: number, last: number] => [
  LOOKS[layer].marks[0],
  LOOKS[layer].marks.at(-1)!,
];
/** How much of the ground is hidden by the last color of a layer, then by one that always shows. */
const [MOST, ALWAYS] = [0.85, 0.65];
/** How much of the ground each color hides. */
export const hidesOf = (layer: LayerName) => {
  const { always, even } = LOOKS[layer];
  return [0, 1 / 3, 2 / 3, 1].map((part) =>
    // What doubles at each step would hardly show at first.
    always ? ALWAYS : MOST * (even ? part : Math.sqrt(part)),
  ) as unknown as Four<number>;
};
/**
 * Slopes between which their color changes, in degrees. Most avalanches start from the first one
 * on.
 */
export const SLOPES = [30, 45] as const;

/** A layer for a step, laid on the ground, with the steep slopes of the snow or not. */
export const forecastOf = (layer: LayerName, step: number, steep: boolean): ForecastSource => ({
  finest: FORECAST_ZOOM,
  samples: SAMPLES,
  reach: LAYERS[layer].reach,
  onLand: LOOKS[layer].onLand,
  ends: endsOf(layer),
  even: LOOKS[layer].even,
  inks: LOOKS[layer].inks,
  hides: hidesOf(layer),
  frozen: LOOKS[layer].frozen,
  steep: LOOKS[layer].avalanches && steep ? { slopes: SLOPES, inks: SLOPE_INKS } : undefined,
  unknown: unknownColor,
  tile: (zoom, x, y) => workshop.forecast(layer, step, zoom, x, y),
});
