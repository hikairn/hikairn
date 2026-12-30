import type { Point } from "@hikairn/engine";
import { getJson } from "./fetch.ts";
import { FORECASTS } from "./sources.ts";

const FORECAST = [
  "temperature_2m", "precipitation", "wind_gusts_10m", "cloud_cover_low", "cloud_cover_mid", "cloud_cover_high",
  "snow_depth", "freezing_level_height", "weather_code",
] as const;

const DAYS = 7;

export type Hourly = Record<(typeof FORECAST)[number], (number | null)[]> & { time: string[] };

/** Hourly forecast at the altitude of a point, for the next days. */
export async function loadForecast([lon, lat, altitude]: Point): Promise<Hourly> {
  const parameters = new URLSearchParams({
    latitude: lat.toFixed(4),
    longitude: lon.toFixed(4),
    elevation: altitude.toFixed(0),
    hourly: FORECAST.join(),
    timezone: "auto",
    forecast_days: String(DAYS),
  });
  return (await getJson<{ hourly: Hourly }>(`${FORECASTS}?${parameters}`)).hourly;
}
