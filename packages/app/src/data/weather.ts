import type { Point } from "@hikairn/engine";
import { getJson } from "./fetch.ts";
import { FORECASTS } from "./sources.ts";

const FORECAST = [
  "temperature_2m", "precipitation", "wind_gusts_10m", "cloud_cover_low", "cloud_cover_mid", "cloud_cover_high",
  "snow_depth", "freezing_level_height", "weather_code",
] as const;

const DAYS = 7;

export type Hourly = Record<(typeof FORECAST)[number], (number | null)[]> & { time: string[] };

/** Model of the whole world that is asked for the snow too. */
const SECOND_OPINION = "ecmwf_ifs";
/** Depth that it gives to glaciers, in meters, which says nothing of the snow. */
const GLACIER = 10;

/** The deepest of two estimates of the snow. The models of a region can miss what lies there, and none at all would look like good news. */
export const deepest = (one: number | null, other: number | null) => {
  const known = [one, other].filter((depth) => depth !== null && depth < GLACIER) as number[];
  return known.length ? Math.max(...known) : null;
};

/** Hourly forecast at the altitude of a point, for the next days. */
export async function loadForecast([lon, lat, altitude]: Point): Promise<Hourly> {
  const ask = async (about: Record<string, string>) => (await getJson<{ hourly: Hourly }>(`${FORECASTS}?${new URLSearchParams({
    latitude: lat.toFixed(4),
    longitude: lon.toFixed(4),
    elevation: altitude.toFixed(0),
    timezone: "auto",
    forecast_days: String(DAYS),
    ...about,
  })}`)).hourly;
  const [forecast, second] = await Promise.all([ask({ hourly: FORECAST.join() }), ask({ hourly: "snow_depth", models: SECOND_OPINION })]);
  return { ...forecast, snow_depth: forecast.snow_depth.map((depth, i) => deepest(depth, second.snow_depth[i] ?? null)) };
}
