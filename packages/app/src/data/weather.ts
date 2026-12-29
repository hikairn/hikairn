import type { Point } from "@hikairn/engine";
import { getJson } from "./fetch.ts";

const FORECAST = [
  "temperature_2m", "precipitation", "wind_gusts_10m", "cloud_cover_low", "cloud_cover_mid", "cloud_cover_high",
  "snow_depth", "freezing_level_height", "weather_code",
] as const;

export type Hourly = Record<(typeof FORECAST)[number], (number | null)[]> & { time: string[] };

/** Hourly forecast at the altitude of each point, for a week. */
export async function loadForecast(points: Point[]): Promise<Hourly[]> {
  const list = (values: number[], digits: number) => values.map((value) => value.toFixed(digits)).join();
  const parameters = new URLSearchParams({
    latitude: list(points.map((point) => point[1]), 4),
    longitude: list(points.map((point) => point[0]), 4),
    elevation: list(points.map((point) => point[2]), 0),
    hourly: FORECAST.join(),
    timezone: "auto",
    forecast_days: "7",
  });
  const places = await getJson<{ hourly: Hourly }[]>(`https://api.open-meteo.com/v1/forecast?${parameters}`);
  return places.map(({ hourly }) => hourly);
}
