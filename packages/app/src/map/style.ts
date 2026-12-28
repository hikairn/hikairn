import type {
  ExpressionSpecification, FilterSpecification, LayerSpecification, SkySpecification, SourceSpecification, StyleSpecification,
} from "maplibre-gl";
import { MAP_TILES } from "../data/sources.ts";
import type { Sun } from "../data/sun.ts";
import type { Locale } from "../i18n.ts";
import { CONTOURS, RELIEF } from "./ground.ts";
import { PHOTOS, PHOTOS_ZOOM } from "./photos.ts";

export type Theme = "light" | "dark";

const palettes = {
  light: {
    ground: "#f3f1ea", wood: "#bfd0ae", grass: "#dfe7cd", rock: "#e3e0da", ice: "#f1f7fb", water: "#8dbdd6", town: "#e4ded4",
    building: "#d3cbbf", road: "#ffffff", roadEdge: "#b9b2a5", path: "#6f675a", contour: "#a5835a", ink: "#2c333c",
    halo: "#fbfaf5", waterInk: "#2f6d8c", shadow: "#454b5a", light: "#fffdf5",
  },
  dark: {
    ground: "#232422", wood: "#26302a", grass: "#292e28", rock: "#2e2e2c", ice: "#454b4d", water: "#2f4a55", town: "#31312f",
    building: "#464643", road: "#5d5d59", roadEdge: "#1a1b19", path: "#9b9b95", contour: "#857559", ink: "#ecece8",
    halo: "#1a1b19", waterInk: "#9cc3cf", shadow: "#080908", light: "#6d6e69",
  },
};

const skies = {
  light: { sky: "#8dbbe0", horizon: "#e3edf3" },
  dark: { sky: "#1c1e1d", horizon: "#3a3d3b" },
  photos: { sky: "#6fa6d6", horizon: "#dbe8f1" },
};
const DUSK = { sky: "#4d6699", horizon: "#f2b27d" };
const NIGHT = { sky: "#0a0f1e", horizon: "#1f2a44" };

const mix = (from: string, to: string, share: number) =>
  `#${[1, 3, 5].map((i) => {
    const [a, b] = [from, to].map((colour) => parseInt(colour.slice(i, i + 2), 16));
    return Math.round(a + (b - a) * Math.min(1, Math.max(0, share))).toString(16).padStart(2, "0");
  }).join("")}`;

/** Colours of the air, which follow the sun when a time is chosen. The dark map keeps its own. */
function airOf(theme: Theme, satellite: boolean, sun: Sun | null) {
  const usual = skies[satellite ? "photos" : theme];
  if (!sun || usual === skies.dark) return usual;
  const at = (part: "sky" | "horizon") =>
    (sun.altitude > 1 ? mix(DUSK[part], usual[part], (sun.altitude - 1) / 11) : mix(NIGHT[part], DUSK[part], (sun.altitude + 8) / 9));
  return { sky: at("sky"), horizon: at("horizon") };
}

export function skyOf(theme: Theme, satellite: boolean, sun: Sun | null): SkySpecification {
  const air = airOf(theme, satellite, sun);
  return {
    "sky-color": air.sky,
    "horizon-color": air.horizon,
    "sky-horizon-blend": 0.7,
    // No haze over the ground: MapLibre ties it to the view, so a place gets hazier as one comes closer.
    "fog-ground-blend": 1,
    "atmosphere-blend": ["interpolate", ["linear"], ["zoom"], 8, 1, 10, 0],
  };
}

/** What shows behind the map: space around the globe, then the horizon, which hides the thin gap left while the globe flattens. */
export function backdrop(theme: Theme, satellite: boolean, sun: Sun | null, zoom: number) {
  return mix("#0d1017", airOf(theme, satellite, sun).horizon, (zoom - 8.5) * 2);
}

/** Direction the usual light comes from, in degrees. */
const USUAL_LIGHT = 335;
export const lightDirection = (sun: Sun | null) => (sun && sun.altitude > 0 ? sun.azimuth : USUAL_LIGHT);

const FONT = ["Noto Sans Regular"];
const BOLD = ["Noto Sans Bold"];
const ITALIC = ["Noto Sans Italic"];

const photos: SourceSpecification = {
  type: "raster", tiles: [PHOTOS], tileSize: 512, maxzoom: PHOTOS_ZOOM,
  attribution: 'Powered by <a href="https://www.esri.com">Esri</a>, Vantor, Earthstar Geographics, and the GIS User Community',
};

const relief = (maxzoom: number): SourceSpecification => ({
  type: "raster-dem", tiles: [RELIEF], encoding: "terrarium", tileSize: 512, maxzoom,
  attribution: 'Relief: Esri, Vantor, Airbus DS, USGS, NGA, NASA, CGIAR, GEBCO, N Robinson, NCEAS, NLS, OS, NMA, Geodatastyrelsen, and the GIS User Community',
});

export const MAX_PITCH = 78;
/** Lines are painted on the ground, so a slope seen from the side widens them. They get thinner as the map tilts, down to half. */
export const thicknessAt = (pitch: number) => 1 - Math.max(0, pitch - 40) / (MAX_PITCH - 40) / 2;
export const thin = (width: number | ExpressionSpecification): ExpressionSpecification => ["*", width, ["global-state", "thickness"]];

/** Line width that grows with the zoom, given as pairs of zoom and width. */
const byZoom = (...stops: number[]): ExpressionSpecification =>
  ["interpolate", ["exponential", 1.4], ["zoom"], ...stops.map((stop, i) => (i % 2 ? thin(stop) : stop))] as unknown as ExpressionSpecification;

export interface StyleOptions {
  theme: Theme;
  /** Shows photos instead of the drawn map. */
  satellite: boolean;
  locale: Locale;
  pitch: number;
  sun: Sun | null;
}

export function createStyle({ theme, satellite, locale, pitch, sun }: StyleOptions): StyleSpecification {
  const colours = palettes[satellite ? "dark" : theme];
  const base = { source: "map" } as const;
  const name: ExpressionSpecification = ["coalesce", ["get", `name:${locale}`], ["get", "name"]];
  const label = { "text-color": colours.ink, "text-halo-color": colours.halo, "text-halo-width": 1.4 };
  const landcover = (id: string, classes: string[], colour: string): LayerSpecification => ({
    ...base, id, type: "fill", "source-layer": "landcover", filter: ["in", ["get", "class"], ["literal", classes]],
    paint: { "fill-color": colour, "fill-antialias": false },
  });
  const road = (id: string, classes: string[], minzoom: number, ...width: number[]): LayerSpecification[] => {
    const filter: FilterSpecification = ["in", ["get", "class"], ["literal", classes]];
    const layout = { "line-cap": "round", "line-join": "round" } as const;
    const shared = { ...base, type: "line", "source-layer": "transportation", minzoom, filter, layout } as const;
    return [
      { ...shared, id: `${id}-edge`, paint: { "line-color": colours.roadEdge, "line-gap-width": byZoom(...width), "line-width": 0.8 } },
      { ...shared, id, paint: { "line-color": colours.road, "line-width": byZoom(...width) } },
    ];
  };

  const ground: LayerSpecification[] = satellite
    ? [{ id: "photos", type: "raster", source: "photos" }]
    : [
        landcover("wood", ["wood"], colours.wood),
        landcover("grass", ["grass", "farmland", "wetland"], colours.grass),
        landcover("rock", ["rock", "sand"], colours.rock),
        landcover("ice", ["ice"], colours.ice),
        {
          ...base, id: "town", type: "fill", "source-layer": "landuse", filter: ["==", ["get", "class"], "residential"],
          paint: { "fill-color": colours.town },
        },
        {
          id: "hillshade", type: "hillshade", source: "shading",
          paint: {
            "hillshade-exaggeration": theme === "dark" ? 0.4 : 0.3,
            // Relative to the ground, not to the screen, so that slopes keep their shade when the map turns.
            "hillshade-illumination-direction": ["global-state", "light"],
            "hillshade-illumination-anchor": "map",
            "hillshade-shadow-color": colours.shadow,
            "hillshade-highlight-color": colours.light,
            "hillshade-accent-color": colours.shadow,
          },
        },
        {
          ...base, id: "water", type: "fill", "source-layer": "water", paint: { "fill-color": colours.water },
        },
        {
          ...base, id: "waterway", type: "line", "source-layer": "waterway",
          paint: { "line-color": colours.water, "line-width": byZoom(9, 0.5, 15, 3) },
        },
        {
          id: "contours", type: "line", source: "contours", "source-layer": "contours",
          paint: {
            "line-color": colours.contour,
            "line-opacity": ["match", ["get", "level"], 1, 0.6, 0.3],
            "line-width": thin(["match", ["get", "level"], 1, 1, 0.6]),
          },
        },
        {
          ...base, id: "building", type: "fill", "source-layer": "building", minzoom: 14,
          paint: { "fill-color": colours.building },
        },
      ];

  return {
    version: 8,
    state: { thickness: { default: thicknessAt(pitch) }, light: { default: lightDirection(sun) } },
    // A globe from afar. It only flattens once the horizon is too close to look curved.
    projection: { type: ["interpolate", ["linear"], ["zoom"], 9, "vertical-perspective", 10, "mercator"] },
    glyphs: "https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf",
    sprite: "https://tiles.openfreemap.org/sprites/ofm_f384/ofm",
    sky: skyOf(theme, satellite, sun),
    // Always on: switching the relief with the tilt makes the camera jump.
    terrain: { source: "terrain" },
    sources: {
      map: { type: "vector", url: MAP_TILES },
      // The ground is drawn with a coarse mesh, which finer tiles would only slow down.
      terrain: relief(12),
      ...(satellite ? { photos } : { shading: relief(14), contours: { type: "vector", tiles: [CONTOURS], minzoom: 11, maxzoom: 15 } }),
    },
    layers: [
      { id: "ground", type: "background", paint: { "background-color": colours.ground } },
      ...ground,
      ...(satellite ? [] : [
        ...road("minor", ["minor", "service"], 11, 11, 0.5, 16, 6),
        ...road("major", ["motorway", "trunk", "primary", "secondary", "tertiary"], 7, 7, 0.6, 16, 11),
      ]),
      {
        ...base, id: "border", type: "line", "source-layer": "boundary", filter: ["<=", ["get", "admin_level"], 2],
        paint: { "line-color": colours.ink, "line-opacity": 0.45, "line-width": 1.2, "line-dasharray": [5, 3] },
      },
      // Every label comes after the ground, which would otherwise be painted once more for each interruption.
      {
        ...base, id: "lake-name", type: "symbol", "source-layer": "water_name",
        layout: { "text-field": name, "text-font": ITALIC, "text-size": 12, "text-max-width": 7 },
        paint: { ...label, "text-color": colours.waterInk },
      },
      ...(satellite ? [] : [{
        id: "contour-heights", type: "symbol", source: "contours", "source-layer": "contours", minzoom: 13,
        filter: [">", ["get", "level"], 0],
        layout: { "symbol-placement": "line", "text-field": ["to-string", ["get", "ele"]], "text-font": FONT, "text-size": 10 },
        // Written on the ground, they cannot be read once the map is tilted.
        paint: {
          "text-color": colours.contour, "text-halo-color": colours.halo, "text-halo-width": 1.2,
          "text-opacity": ["step", ["global-state", "thickness"], 0, 0.95, 1],
        },
      } satisfies LayerSpecification]),
      {
        ...base, id: "peak", type: "symbol", "source-layer": "mountain_peak", minzoom: 10,
        filter: ["all", ["has", "name"], ["in", ["get", "class"], ["literal", ["peak", "volcano", "saddle"]]]],
        layout: {
          "symbol-sort-key": ["get", "rank"],
          "text-field": [
            "concat", ["case", ["==", ["get", "class"], "saddle"], "", "▲\n"], name,
            ["case", ["has", "ele"], ["concat", "\n", ["to-string", ["get", "ele"]], " m"], ""],
          ],
          "text-font": FONT, "text-size": 11.5, "text-anchor": "top", "text-offset": [0, -0.6],
        },
        paint: label,
      },
      {
        ...base, id: "hut", type: "symbol", "source-layer": "poi", minzoom: 12,
        filter: ["in", ["get", "subclass"], ["literal", ["alpine_hut", "wilderness_hut", "shelter", "drinking_water", "parking"]]],
        layout: {
          "icon-image": [
            "match", ["get", "subclass"], "alpine_hut", "lodging_11", "drinking_water", "drinking_water_11", "parking", "parking_11", "shelter_11",
          ],
          "text-field": ["match", ["get", "subclass"], ["alpine_hut", "wilderness_hut"], name, ""],
          "text-font": BOLD, "text-size": 11.5, "text-anchor": "top", "text-offset": [0, 0.7], "text-optional": true,
        },
        paint: label,
      },
      {
        ...base, id: "place", type: "symbol", "source-layer": "place", minzoom: 4,
        filter: ["in", ["get", "class"], ["literal", ["city", "town", "village", "hamlet"]]],
        layout: {
          "symbol-sort-key": ["get", "rank"],
          "text-field": name,
          "text-font": ["match", ["get", "class"], ["city", "town"], ["literal", BOLD], ["literal", FONT]],
          "text-size": ["match", ["get", "class"], "city", 17, "town", 14.5, "village", 12.5, 11],
          "text-max-width": 8,
        },
        paint: label,
      },
      {
        ...base, id: "country", type: "symbol", "source-layer": "place", maxzoom: 6, filter: ["==", ["get", "class"], "country"],
        layout: { "text-field": name, "text-font": BOLD, "text-size": 14 }, paint: label,
      },
    ],
  };
}
