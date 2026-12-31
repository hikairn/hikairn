import type { ForecastSource } from "@hikairn/engine/scene";
import { FORECAST_ZOOM, type LayerName, LAYERS, SAMPLES, SNOW_COVER } from "@hikairn/forecast";
import {
  CLOUD_INKS,
  FLAKE_INKS,
  GUST_INKS,
  RAIN_INKS,
  SLOPE_INKS,
  SNOW_INKS,
  unknownColor,
} from "../colors.ts";
import { workshop } from "../data/workshop.ts";

interface Look extends Pick<ForecastSource, "inks" | "frozen"> {
  /** Values written under the colors, from the one where they start to the one where they end. */
  marks: number[];
}

/**
 * How each layer looks. Snow goes from 5 cm to 4 m, as on the maps of the Swiss service. Gusts show
 * from 30 km/h.
 */
export const LOOKS: Record<LayerName, Look> = {
  snow: { inks: SNOW_INKS, marks: [SNOW_COVER, 0.2, 0.5, 1, 2, 4] },
  rain: { inks: RAIN_INKS, frozen: FLAKE_INKS, marks: [0.5, 2, 5, 10, 30] },
  gusts: { inks: GUST_INKS, marks: [30, 45, 60, 80, 120] },
  clouds: { inks: CLOUD_INKS, marks: [20, 40, 60, 80, 100] },
};
export const endsOf = (layer: LayerName): [first: number, last: number] => [
  LOOKS[layer].marks[0],
  LOOKS[layer].marks.at(-1)!,
];
/** Meters of fresh snow for each mm of water, as forecasters usually count. */
export const FRESH = 0.01;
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
  ends: endsOf(layer),
  inks: LOOKS[layer].inks,
  frozen: LOOKS[layer].frozen,
  steep: layer === "snow" && steep ? { slopes: SLOPES, inks: SLOPE_INKS } : undefined,
  unknown: unknownColor,
  tile: (zoom, x, y) => workshop.forecast(layer, step, zoom, x, y),
});
