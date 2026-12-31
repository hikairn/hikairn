import type { Hourly } from "./data/weather.ts";
import type { formatter, Strings } from "./i18n.ts";

/** Hours of the day that count. */
export const [FIRST_HOUR, LAST_HOUR] = [6, 20];

/** Starting values, in the units of the forecast. */
const rules = { gusts: 60, strongGusts: 80, snow: 0.05, deepSnow: 0.3, cloud: 60, storm: 95 };
/** Rough ceiling of low cloud and of middle cloud, in meters. */
const [LOW_CLOUD, MIDDLE_CLOUD] = [2500, 6000];
/** Layer of cloud that wraps a place at some altitude. */
export const cloudAt = (altitude: number) => (altitude < LOW_CLOUD ? "cloud_cover_low" : altitude < MIDDLE_CLOUD ? "cloud_cover_mid" : "cloud_cover_high");

/** Skies, each with the first of its codes in the forecast, from the clearest. */
const SKIES = [["clear", 0], ["partly", 1], ["overcast", 3], ["fog", 45], ["drizzle", 51], ["rain", 61], ["snow", 71], ["rain", 80], ["snow", 85], ["storm", 95]] as const;
export type Sky = (typeof SKIES)[number][0];
export const skyOf = (code: number): Sky => SKIES.findLast(([, first]) => code >= first)![0];

export const datesOf = ({ time }: Hourly) => [...new Set(time.map((hour) => hour.slice(0, 10)))];
export const hourIn = (time: string) => Number(time.slice(11, 13));

/** Positions of the daytime hours of a day in the forecast. */
export function daytime(forecast: Hourly, day: number): number[] {
  const date = datesOf(forecast)[day];
  return forecast.time.flatMap((time, i) =>
    (time.startsWith(date) && hourIn(time) >= FIRST_HOUR && hourIn(time) <= LAST_HOUR ? [i] : []));
}

/** Values of the daytime hours of a day, without those that are missing. */
export const valuesOf = (forecast: Hourly, day: number, key: Exclude<keyof Hourly, "time">) =>
  daytime(forecast, day).map((i) => forecast[key][i]).filter((value) => value !== null && value !== undefined);

/** What can make a day worse. */
export type Hazard = "storm" | "snow" | "gusts" | "frost" | "cloud";

/** Judges a day at the highest point. Missing data never counts as good news. */
export function judge(forecast: Hourly, day: number, altitude: number, t: Strings, format: ReturnType<typeof formatter>) {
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
    ["storm", storm !== null && storm >= rules.storm && t.storm],
    ["snow", snow !== null && snow >= rules.snow && t.snow(format.measure("snow", snow))],
    ["gusts", gusts !== null && gusts >= rules.gusts && t.wind(format.measure("speed", gusts))],
    ["frost", freezing !== null && freezing < altitude && t.frost(format.height(freezing))],
    ["cloud", cloud !== null && cloud >= rules.cloud && t.summitCloud],
  ];
  const gaps: [Hazard, string | false][] = [["snow", snow === null && t.snowUnknown], ["frost", freezing === null && t.frostUnknown]];
  const known = (reasons: typeof gaps) => reasons.filter((reason): reason is [Hazard, string] => reason[1] !== false);

  const against = (storm ?? 0) >= rules.storm || (gusts ?? 0) >= rules.strongGusts || (snow ?? 0) >= rules.deepSnow;
  const incomplete = [storm, gusts, snow, freezing, cloud].includes(null);
  const verdict = against ? "against" : known(cautions).length ? "caution" : incomplete ? "unknown" : "clear";
  return { verdict, reasons: known([...cautions, ...gaps]) } as const;
}
