import type { Map as MapLibre, MapSourceDataEvent, RasterTileSource, SkySpecification } from "maplibre-gl";
import { sunAt } from "../data/sun.ts";
import { lightTiles } from "./protocols.ts";
import type { Palette } from "./style.ts";

/** Height of the sky, then its horizon and the haze, for each palette and at night. */
const SKIES: Record<Palette | "night", [sky: string, horizon: string]> = {
  light: ["#5b8fc4", "#c9dbe8"], satellite: ["#4f86bd", "#c3d6e4"], dark: ["#1d2b3d", "#3b4a58"], night: ["#0b1220", "#1b2430"],
};
/** Degrees above and below the horizon between which the day turns into the night. */
const DUSK = 6;

function mix(one: string, other: string, share: number) {
  const [from, to] = [one, other].map((colour) => [1, 3, 5].map((at) => parseInt(colour.slice(at, at + 2), 16)));
  return `#${from.map((value, i) => Math.round(value + (to[i] - value) * share).toString(16).padStart(2, "0")).join("")}`;
}

/** The sky over a place at a time, or by day without any. */
export function skyAt(palette: Palette, moment: number | null, place: [number, number]): SkySpecification {
  const altitude = moment === null ? 90 : sunAt(moment, place).altitude;
  const night = Math.min(1, Math.max(0, (DUSK - altitude) / (2 * DUSK)));
  const [sky, horizon] = SKIES[palette].map((colour, i) => mix(colour, SKIES.night[i], night));
  return {
    "sky-color": sky, "horizon-color": horizon, "fog-color": horizon, "sky-horizon-blend": 0.8, "horizon-fog-blend": 0.8, "fog-ground-blend": 0.7,
    "atmosphere-blend": ["interpolate", ["linear"], ["zoom"], 0, 1, 9, 1, 12, 0],
  };
}

/** Lights the map at the time that is chosen. Times that go by while a light is worked out are skipped, so the map follows the hand. */
export function lightWith(map: MapLibre) {
  let wanted: number | null = null;
  let shown: number | null = null;
  let busy = false;
  const next = () => {
    const source = map.getSource<RasterTileSource>("light");
    if (busy || wanted === shown || !source) return;
    busy = true;
    shown = wanted;
    source.setTiles(lightTiles(shown));
  };
  map.on("sourcedata", ({ sourceId }: MapSourceDataEvent) => {
    if (!busy || sourceId !== "light" || !map.isSourceLoaded("light")) return;
    busy = false;
    next();
  });
  return (moment: number | null) => {
    wanted = moment;
    next();
  };
}
