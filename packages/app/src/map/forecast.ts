import type { ForecastSource } from "@hikairn/engine/scene";
import { FINEST, type LayerName, LAYERS, SAMPLES } from "@hikairn/forecast";
import { FLAKE_INKS, GUST_INKS, RAIN_INKS, SLOPE_INKS, SNOW_INKS, unknownColor } from "../colors.ts";
import { forecastTile } from "../data/workshop.ts";

interface Look extends Pick<ForecastSource, "ends" | "inks" | "frozen"> {
  /** Values written under the colors. */
  marks: number[];
  /** Days that can be looked at, today being the first. */
  days: number;
}

/** How each layer looks. Snow goes from 5 cm to 4 m, as on the maps of the Swiss service. Under 30 km/h, gusts bother nobody. */
export const LOOKS: Record<LayerName, Look> = {
  snow: { ends: [0.05, 4], inks: SNOW_INKS, marks: [0.05, 0.2, 0.5, 1, 2, 4], days: 7 },
  rain: { ends: [0.5, 30], inks: RAIN_INKS, frozen: FLAKE_INKS, marks: [0.5, 2, 5, 10, 30], days: 2 },
  gusts: { ends: [30, 120], inks: GUST_INKS, marks: [30, 45, 60, 80, 120], days: 2 },
};
/** Meters of fresh snow for each mm of water, as forecasters usually count. */
export const FRESH = 0.01;
/** Slopes between which their color changes, in degrees. Most avalanches start from the first one on. */
export const SLOPES = [30, 45] as const;

/** A layer for a step, laid on the ground, with the steep slopes of the snow or not. */
export const forecastOf = (layer: LayerName, step: number, steep: boolean): ForecastSource => ({
  finest: FINEST,
  samples: SAMPLES,
  reach: LAYERS[layer].reach,
  hides: [0.5, 0.75],
  ends: LOOKS[layer].ends,
  inks: LOOKS[layer].inks,
  frozen: LOOKS[layer].frozen,
  steep: layer === "snow" && steep ? { slopes: SLOPES, inks: SLOPE_INKS } : undefined,
  unknown: unknownColor,
  tile: (zoom, x, y) => forecastTile(layer, step, zoom, x, y),
});
