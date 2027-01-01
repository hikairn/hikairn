import { SNOW_COVER } from "@hikairn/forecast";
import type { Hourly } from "../data/weather.ts";
import type { formatter, Strings } from "../i18n.ts";

/** Hours of the day that count. */
export const [FIRST_HOUR, LAST_HOUR] = [6, 20];

/** Gusts that make it hard to walk upright on a ridge, then those that can throw one down, in km/h. */
const [GUSTS, STRONG_GUSTS] = [60, 80];
/** Snow that one sinks into at each step, in meters. */
const DEEP_SNOW = 0.3;
/** Share of the sky from which clouds hide what is around, in percent. */
const CLOUDY = 60;
/** Ceiling of low cloud and of middle cloud as Open-Meteo counts them, in meters. */
const [LOW_CLOUD, MIDDLE_CLOUD] = [3000, 8000];
/** Layer of cloud that wraps a place at some altitude. */
export const cloudAt = (altitude: number) =>
  altitude < LOW_CLOUD
    ? "cloud_cover_low"
    : altitude < MIDDLE_CLOUD
      ? "cloud_cover_mid"
      : "cloud_cover_high";

/** Skies, each with the first of its codes in the forecast, from the clearest. */
const SKIES = [
  ["clear", 0],
  ["partly", 1],
  ["overcast", 3],
  ["fog", 45],
  ["drizzle", 51],
  ["rain", 61],
  ["snow", 71],
  ["rain", 80],
  ["snow", 85],
  ["storm", 95],
] as const;
export type Sky = (typeof SKIES)[number][0];
export const skyOf = (code: number): Sky => SKIES.findLast(([, first]) => code >= first)![0];

export const datesOf = ({ time }: Hourly) => [...new Set(time.map((hour) => hour.slice(0, 10)))];
export const hourIn = (time: string) => Number(time.slice(11, 13));

/** Positions of the daytime hours of a day in the forecast. */
export function daytime(forecast: Hourly, day: number): number[] {
  const date = datesOf(forecast)[day];
  return forecast.time.flatMap((time, i) =>
    time.startsWith(date) && hourIn(time) >= FIRST_HOUR && hourIn(time) <= LAST_HOUR ? [i] : [],
  );
}

/** Values of the daytime hours of a day, without those that are missing. */
export const valuesOf = (forecast: Hourly, day: number, key: Exclude<keyof Hourly, "time">) =>
  daytime(forecast, day)
    .map((i) => forecast[key][i])
    .filter((value) => value !== null && value !== undefined);

/** What can make a day worse. */
export type Hazard = "storm" | "snow" | "gusts" | "frost" | "cloud";

/** Judges a day at the highest point. A day with missing data is never "clear". */
export function judgeDay(
  forecast: Hourly,
  day: number,
  altitude: number,
  t: Strings,
  format: ReturnType<typeof formatter>,
) {
  const extreme = (key: Exclude<keyof Hourly, "time">, pick: (...values: number[]) => number) => {
    const values = valuesOf(forecast, day, key);
    return values.length ? pick(...values) : null;
  };
  const storm = extreme("weather_code", Math.max);
  const gusts = extreme("wind_gusts_10m", Math.max);
  const snow = extreme("snow_depth", Math.max);
  const freezing = extreme("freezing_level_height", Math.min);
  const cloud = extreme(cloudAt(altitude), Math.max);

  const cautions: [Hazard, string | false][] = [
    ["storm", storm !== null && skyOf(storm) === "storm" && t.storm],
    ["snow", snow !== null && snow >= SNOW_COVER && t.snow(format.measure("snow", snow))],
    ["gusts", gusts !== null && gusts >= GUSTS && t.wind(format.measure("speed", gusts))],
    ["frost", freezing !== null && freezing < altitude && t.frost(format.height(freezing))],
    ["cloud", cloud !== null && cloud >= CLOUDY && t.summitCloud],
  ];
  const gaps: [Hazard, string | false][] = [
    ["snow", snow === null && t.snowUnknown],
    ["frost", freezing === null && t.frostUnknown],
  ];
  const known = (reasons: typeof gaps) =>
    reasons.filter((reason): reason is [Hazard, string] => reason[1] !== false);

  const against =
    skyOf(storm ?? 0) === "storm" || (gusts ?? 0) >= STRONG_GUSTS || (snow ?? 0) >= DEEP_SNOW;
  const incomplete = [storm, gusts, snow, freezing, cloud].includes(null);
  const verdict = against
    ? "against"
    : known(cautions).length
      ? "caution"
      : incomplete
        ? "unknown"
        : "clear";
  return { verdict, reasons: known([...cautions, ...gaps]) } as const;
}
