import type {
  ExpressionSpecification, FilterSpecification, LayerSpecification, SourceSpecification, StyleSpecification,
} from "maplibre-gl";
import { type ColourMode, ramp, unknownColour } from "../colours.ts";
import { MAP_TILES, RELIEF_TILES } from "../data/sources.ts";
import type { Locale } from "../i18n.ts";
import { RATING_ZOOM } from "../store.ts";
import { skyAt } from "./light.ts";
import { lightTiles, photoSource, receptionSource, trailSource } from "./protocols.ts";

export type Theme = "light" | "dark";

/** Few colours, all flat: the light on the relief says the rest. */
export const palettes = {
  light: {
    bare: "#d6d0bf", sand: "#dccfae", ice: "#e9eef2", wood: "#8c9f7b", grass: "#b7c29f", rock: "#b9b3a8", town: "#c1b7a8",
    water: "#6a93ad", building: "#a3998b", road: "#f4f1ea", roadEdge: "#9d9587", contour: "#7a5f42",
    ink: "#20262e", halo: "#fbfaf5", waterInk: "#1d5a78",
  },
  dark: {
    bare: "#3b3b37", sand: "#4a4336", ice: "#727b80", wood: "#2e3a32", grass: "#3b4338", rock: "#454540", town: "#4a4944",
    water: "#2c4b58", building: "#5e5c57", road: "#7d7b75", roadEdge: "#262724", contour: "#9a8867",
    ink: "#f2f2ee", halo: "#141513", waterInk: "#a9d3e2",
  },
  /** Photos cover the ground, so `bare` only shows until they come. */
  satellite: {
    bare: "#7d7a68", ice: "#f7f7f6", building: "#8d867b", contour: "#f4f1ea",
    ink: "#ffffff", halo: "#1c1e1d", waterInk: "#cfe6f0",
  },
};
export type Palette = keyof typeof palettes;

const FONT = ["Noto Sans Regular"];
const BOLD = ["Noto Sans Bold"];
const ITALIC = ["Noto Sans Italic"];

const relief: SourceSpecification = {
  type: "raster-dem", tiles: [RELIEF_TILES], encoding: "terrarium", tileSize: 512, maxzoom: 14,
  attribution: '<a href="https://mapterhorn.com/attribution">Mapterhorn</a>',
};

export const MAX_PITCH = 78;
/** Tilt of the view in relief when it is asked for. */
export const USUAL_PITCH = 60;
/** Lines are painted on the ground, so a slope seen from the side widens them. They get thinner as the map tilts, down to two thirds, by steps, as all is painted again then. */
export const thicknessAt = (pitch: number) => 1 - Math.max(0, Math.round(pitch / 10) - 4) / 12;
export const thin = (width: number | ExpressionSpecification): ExpressionSpecification => ["*", width, ["global-state", "thickness"]];

/** Line width that grows with the zoom, given as pairs of zoom and width. */
const byZoom = (...stops: number[]): ExpressionSpecification =>
  ["interpolate", ["exponential", 1.4], ["zoom"], ...stops.map((stop, i) => (i % 2 ? thin(stop) : stop))] as unknown as ExpressionSpecification;

/** All that the drawn map paints on the ground. */
function drawnGround(colours: (typeof palettes)[Theme]): LayerSpecification[] {
  const base = { source: "map" } as const;
  const landcover = (id: string, classes: string[], colour: string): LayerSpecification => ({
    ...base, id, type: "fill", "source-layer": "landcover", filter: ["in", ["get", "class"], ["literal", classes]],
    paint: { "fill-color": colour, "fill-antialias": false },
  });
  // Layers that came in at some zoom would have all the ground painted again there. These come with their tiles.
  const road = (id: string, classes: string[], ...width: number[]): LayerSpecification[] => {
    const filter: FilterSpecification = ["in", ["get", "class"], ["literal", classes]];
    const layout = { "line-cap": "round", "line-join": "round" } as const;
    const shared = { ...base, type: "line", "source-layer": "transportation", filter, layout } as const;
    return [
      { ...shared, id: `${id}-edge`, paint: { "line-color": colours.roadEdge, "line-gap-width": byZoom(...width), "line-width": 0.8 } },
      { ...shared, id, paint: { "line-color": colours.road, "line-width": byZoom(...width) } },
    ];
  };
  return [
    landcover("wood", ["wood"], colours.wood),
    landcover("grass", ["grass", "farmland", "wetland"], colours.grass),
    landcover("rock", ["rock"], colours.rock),
    landcover("sand", ["sand"], colours.sand),
    landcover("ice", ["ice"], colours.ice),
    {
      ...base, id: "town", type: "fill", "source-layer": "landuse", filter: ["==", ["get", "class"], "residential"],
      paint: { "fill-color": colours.town },
    },
    { ...base, id: "water", type: "fill", "source-layer": "water", paint: { "fill-color": colours.water } },
    {
      ...base, id: "waterway", type: "line", "source-layer": "waterway",
      paint: { "line-color": colours.water, "line-width": byZoom(9, 0.5, 15, 3) },
    },
    { ...base, id: "building", type: "fill", "source-layer": "building", paint: { "fill-color": colours.building } },
    ...road("minor", ["minor", "service"], 11, 0.5, 16, 6),
    ...road("major", ["motorway", "trunk", "primary", "secondary", "tertiary"], 7, 0.6, 16, 11),
  ];
}

/** Colour of each stretch of trail. */
const colourBy = (mode: ColourMode) =>
  ["case", ["get", "road"], "#edebe3", ["match", ["get", mode], ...ramp.flatMap((colour, level) => [level, colour]), unknownColour]] as unknown as ExpressionSpecification;
/** What tells that a level is not sure, for the scales that say so. */
const UNSURE: Partial<Record<ColourMode, string>> = { grade: "estimated", exposure: "coarse" };
const dashesOf = (mode: ColourMode): ExpressionSpecification =>
  ["case", ["to-boolean", ["get", UNSURE[mode] ?? "none"]], ["literal", [2, 1]], ["literal", [1, 0]]];

/** Trails and what the user looks at, painted on the ground. */
function trailLayers(colour: ColourMode, { ink, halo }: Pick<(typeof palettes)[Palette], "ink" | "halo">): LayerSpecification[] {
  const layout = { "line-cap": "round", "line-join": "round" } as const;
  const trails = { type: "line", source: "trails", "source-layer": "trails" } as const;
  const circle = (id: string, radius: number, fill: string, ring: string): LayerSpecification => ({
    id, type: "circle", source: id,
    paint: { "circle-radius": radius, "circle-color": fill, "circle-stroke-color": ring, "circle-stroke-width": 3, "circle-pitch-alignment": "map" },
  });
  return [
    // Hikes are a band of ink under the trails that they follow.
    { id: "hikes", type: "line", source: "hikes", layout, paint: { "line-color": ink, "line-width": byZoom(10, 3, 15, 9) } },
    { id: "pointed", type: "line", source: "pointed", layout, paint: { "line-color": ink, "line-width": byZoom(10, 6, 15, 15) } },
    { ...trails, id: "trail-edges", layout, paint: { "line-color": halo, "line-opacity": 0.5, "line-width": byZoom(9, 1.6, 15, 6) } },
    { ...trails, id: "trails", layout: { "line-join": "round" }, paint: { "line-color": colourBy(colour), "line-width": byZoom(9, 1, 15, 3.8), "line-dasharray": dashesOf(colour) } },
    { id: "track-edge", type: "line", source: "track", layout, paint: { "line-color": halo, "line-width": byZoom(9, 6, 15, 11) } },
    { id: "track", type: "line", source: "track", layout, paint: { "line-color": colourBy(colour), "line-width": byZoom(9, 3.5, 15, 7) } },
    circle("stops", 6, "#ffffff", "#1c1e1d"),
    circle("cursor", 7, "#1c1e1d", "#ffffff"),
  ];
}

/** Layers of the places that one can point at. */
export const PLACE_LAYERS = ["peak", "hut", "lake-name", "place"];

export interface StyleOptions {
  palette: Palette;
  locale: Locale;
  contourTiles: string;
  pitch: number;
  colour: ColourMode;
  reception: boolean;
  /** Time that lights the map, or nothing for the usual morning. */
  moment: number | null;
  centre: [number, number];
}

export function createStyle({ palette, locale, contourTiles, pitch, colour, reception, moment, centre }: StyleOptions): StyleSpecification {
  const { bare, ink, halo, waterInk, building, contour } = palettes[palette];
  const base = { source: "map" } as const;
  const name: ExpressionSpecification = ["coalesce", ["get", `name:${locale}`], ["get", "name"]];
  const label = { "text-color": ink, "text-halo-color": halo, "text-halo-width": 1.4 };

  return {
    version: 8,
    // Colours change at once, like the light on them.
    transition: { duration: 0 },
    state: { thickness: { default: thicknessAt(pitch) } },
    // A globe, which flattens between zooms 11 and 12: any closer, its positions are not precise enough for graphics cards.
    projection: { type: "globe" },
    glyphs: "https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf",
    sprite: "https://tiles.openfreemap.org/sprites/ofm_f384/ofm",
    // Always on: switching the relief with the tilt makes the camera jump.
    terrain: { source: "terrain" },
    sky: skyAt(palette, moment, centre),
    sources: {
      map: { type: "vector", url: MAP_TILES },
      terrain: relief,
      ...(palette === "satellite" ? { photos: photoSource } : {}),
      light: { type: "raster", tiles: lightTiles(moment), tileSize: 512, maxzoom: 14 },
      reception: receptionSource,
      trails: trailSource,
      contours: { type: "vector", tiles: [contourTiles], minzoom: 11, maxzoom: 15 },
    },
    layers: [
      // It leaves no hole in the ground, through which the slope behind would show.
      { id: "bare", type: "background", paint: { "background-color": bare } },
      ...(palette === "satellite" ? [{ id: "photos", type: "raster", source: "photos", paint: { "raster-fade-duration": 0 } } as const] : drawnGround(palettes[palette])),
      {
        ...base, id: "border", type: "line", "source-layer": "boundary", filter: ["<=", ["get", "admin_level"], 2],
        paint: { "line-color": ink, "line-opacity": 0.45, "line-width": 1.2, "line-dasharray": [5, 3] },
      },
      {
        id: "reception", type: "raster", source: "reception", minzoom: RATING_ZOOM,
        layout: { visibility: reception ? "visible" : "none" }, paint: { "raster-fade-duration": 0 },
      },
      { id: "light", type: "raster", source: "light", paint: { "raster-fade-duration": 0 } },
      {
        id: "contours", type: "line", source: "contours", "source-layer": "contours",
        paint: { "line-color": contour, "line-opacity": 0.55, "line-width": ["match", ["get", "level"], 1, 1.2, 0.6] },
      },
      ...trailLayers(colour, { ink, halo }),
      {
        ...base, id: "buildings", type: "fill-extrusion", "source-layer": "building", minzoom: 14,
        paint: { "fill-extrusion-color": building, "fill-extrusion-height": ["coalesce", ["get", "render_height"], 5], "fill-extrusion-base": ["coalesce", ["get", "render_min_height"], 0] },
      },
      // Every label comes after the ground, which would otherwise be painted once more for each interruption.
      {
        ...base, id: "lake-name", type: "symbol", "source-layer": "water_name",
        layout: { "text-field": name, "text-font": ITALIC, "text-size": 12, "text-max-width": 7 },
        paint: { ...label, "text-color": waterInk },
      },
      {
        id: "contour-heights", type: "symbol", source: "contours", "source-layer": "contours", minzoom: 13,
        filter: [">", ["get", "level"], 0],
        layout: {
          "symbol-placement": "line", "text-field": ["to-string", ["get", "ele"]], "text-font": FONT, "text-size": 10,
          // Written on the ground, they cannot be read once the map is tilted. They are not even worked out then.
          visibility: ["step", ["global-state", "thickness"], "none", 0.95, "visible"],
        },
        paint: { "text-color": ink, "text-halo-color": halo, "text-halo-width": 1.2 },
      },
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
