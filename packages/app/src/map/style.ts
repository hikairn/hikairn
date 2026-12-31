import type {
  ExpressionSpecification, FilterSpecification, LayerSpecification, LineLayerSpecification, SourceSpecification, StyleSpecification,
} from "maplibre-gl";
import { FINE, TILE_SIZE } from "@hikairn/engine";
import { INK, PAPER } from "../colors.ts";
import { MAP_FONTS, MAP_ICONS, MAP_TILES, PARK_CLASS, PARK_LAYER, RELIEF_TILES } from "../data/sources.ts";
import type { Locale } from "../i18n.ts";
import { CONTOUR_HEIGHTS } from "./contours.ts";
import { placedBetween } from "./fading.ts";
import type { Theme } from "../theme.ts";
import { measuresOf, type Units } from "../units.ts";
import { VIEWPOINT } from "./icons.ts";
import { PHOTOS } from "./pictures.ts";
import { FIRST_ZOOM, PARKS_ZOOM, PHOTO_TILES_ZOOM } from "../zooms.ts";

/** Few colors, all flat: the light on the relief says the rest. `air` is the light of the sky and of the haze, 1 being that of the day. */
export const palettes = {
  light: {
    air: 1, bare: "#d6d0bf", snow: "#fbfcfe", sand: "#dccfae", ice: "#e9eef2", wood: "#8c9f7b", grass: "#b7c29f", rock: "#b9b3a8", town: "#c1b7a8",
    water: "#6a93ad", building: "#a3998b", road: "#f4f1ea", roadEdge: "#9d9587", contour: "#7a5f42",
    ink: "#20262e", halo: "#fbfaf5", waterInk: "#1d5a78", park: "#00803a", parkInk: "#00662e",
  },
  dark: {
    air: 0.15, bare: "#3b3b37", snow: "#a9b1b8", sand: "#4a4336", ice: "#727b80", wood: "#2e3a32", grass: "#3b4338", rock: "#454540", town: "#4a4944",
    water: "#2c4b58", building: "#5e5c57", road: "#7d7b75", roadEdge: "#262724", contour: "#9a8867",
    ink: "#f2f2ee", halo: "#141513", waterInk: "#a9d3e2", park: "#1f6b34", parkInk: "#8fcf9b",
  },
  /** Photos cover the ground, so `bare` is only their usual tone, which sets how long they are exposed and shows until they come. */
  satellite: {
    air: 1, bare: "#7d7a68", snow: "#f4f7fa", building: "#8d867b", contour: "#f4f1ea",
    ink: PAPER, halo: INK, waterInk: "#cfe6f0", park: "#4fd068", parkInk: "#c6efb9",
  },
};
export type Palette = keyof typeof palettes;

const FONT = ["Noto Sans Regular"];
const BOLD = ["Noto Sans Bold"];
const ITALIC = ["Noto Sans Italic"];

const relief: SourceSpecification = {
  type: "raster-dem", tiles: [RELIEF_TILES], encoding: "terrarium", tileSize: TILE_SIZE, maxzoom: FINE,
};

/** Degrees from which lines get thinner, then those of each step, as all is painted again then, and what each one takes away. */
const [THINNER_FROM, THINNER_STEP, THINNER_BY] = [40, 10, 1 / 8];
/** Lines are painted on the ground, so a slope seen from the side widens them. They get thinner as the map tilts, down to half. */
export const thicknessAt = (pitch: number) => 1 - Math.max(0, Math.round((pitch - THINNER_FROM) / THINNER_STEP)) * THINNER_BY;
const thin = (width: number | ExpressionSpecification): ExpressionSpecification => ["*", width, ["global-state", "thickness"]];

/** Line width that grows with the zoom, given as pairs of zoom and width. */
const byZoom = (...stops: number[]): ExpressionSpecification =>
  ["interpolate", ["exponential", 1.4], ["zoom"], ...stops.map((stop, i) => (i % 2 ? thin(stop) : stop))] as unknown as ExpressionSpecification;

/** Whether a line runs through a mountain, or not. */
const tunnel = (is: boolean): ExpressionSpecification => [is ? "==" : "!=", ["get", "brunnel"], "tunnel"];
/** What a line looks like there: the same one, dashed and faint. */
const UNDER = { "line-opacity": 0.5, "line-dasharray": [2, 2] } satisfies LineLayerSpecification["paint"];
/** Lines of some classes of roads, railways and lifts, in the open or in tunnels. */
const linesOf = (classes: string[], under = false) => ({
  type: "line", source: "map", "source-layer": "transportation", filter: ["all", tunnel(under), ["in", ["get", "class"], ["literal", classes]]] satisfies FilterSpecification,
}) as const;

/** Where buildings stand, on the drawn map as on the photos. */
const buildings = (color: string): LayerSpecification =>
  ({ id: "building", type: "fill", source: "map", "source-layer": "building", paint: { "fill-color": color } });

/** Railways and lifts. Their widths and their dashes are those of Bright, the style that OpenMapTiles made for these tiles. */
function railways(color: string): LayerSpecification[] {
  const [rail, lift] = [["rail"], ["aerialway"]];
  const width = byZoom(14, 0.4, 15, 0.75, 20, 2);
  return [
    { ...linesOf(rail), id: "rail", paint: { "line-color": color, "line-width": width } },
    { ...linesOf(rail), id: "rail-bars", paint: { "line-color": color, "line-width": byZoom(14.5, 0, 15, 3, 20, 8), "line-dasharray": [0.2, 8] } },
    { ...linesOf([...rail, ...lift], true), id: "rail-tunnel", paint: { "line-color": color, "line-width": width, ...UNDER } },
    { ...linesOf(lift), id: "lift", layout: { "line-cap": "round" }, paint: { "line-color": color, "line-width": byZoom(11, 1, 19, 2.5) } },
    { ...linesOf(lift), id: "lift-dashes", layout: { "line-cap": "round" }, paint: { "line-color": color, "line-width": byZoom(11, 3, 19, 5.5), "line-dasharray": [2, 3] } },
  ];
}

/** All that the drawn map paints on the ground. */
function drawnGround(colors: (typeof palettes)[Theme]): LayerSpecification[] {
  const base = { source: "map" } as const;
  const landcover = { ...base, type: "fill", "source-layer": "landcover" } as const;
  // Layers that came in at some zoom would have all the ground painted again there. These come with their tiles.
  const road = (id: string, classes: string[], ...width: number[]): LayerSpecification[] => {
    const shared = { ...linesOf(classes), layout: { "line-cap": "round", "line-join": "round" } } as const;
    return [
      { ...shared, id: `${id}-edge`, paint: { "line-color": colors.roadEdge, "line-gap-width": byZoom(...width), "line-width": 0.8 } },
      { ...shared, id, paint: { "line-color": colors.road, "line-width": byZoom(...width) } },
      { ...linesOf(classes, true), id: `${id}-tunnel`, paint: { "line-color": colors.road, "line-width": byZoom(...width), ...UNDER } },
    ];
  };
  return [
    {
      ...landcover, id: "land", filter: ["!=", ["get", "class"], "ice"],
      // One layer for all, as each one takes time in every picture.
      paint: {
        "fill-color": ["match", ["get", "class"], "wood", colors.wood, "rock", colors.rock, "sand", colors.sand, colors.grass],
        "fill-antialias": false,
      },
    },
    {
      ...base, id: "town", type: "fill", "source-layer": "landuse", filter: ["==", ["get", "class"], "residential"],
      paint: { "fill-color": colors.town },
    },
    { ...base, id: "water", type: "fill", "source-layer": "water", paint: { "fill-color": colors.water } },
    // Shelves of ice float on the sea.
    { ...landcover, id: "ice", filter: ["==", ["get", "class"], "ice"], paint: { "fill-color": colors.ice, "fill-antialias": false } },
    ...[false, true].map((under): LayerSpecification => ({
      ...base, id: under ? "waterway-tunnel" : "waterway", type: "line", "source-layer": "waterway", filter: tunnel(under),
      paint: { "line-color": colors.water, "line-width": byZoom(9, 0.5, 15, 3), ...(under && UNDER) },
    })),
    buildings(colors.building),
    ...road("minor", ["minor", "service"], 11, 0.5, 16, 6),
    ...road("major", ["motorway", "trunk", "primary", "secondary", "tertiary"], 7, 0.6, 16, 11),
  ];
}

/** What serves hikers, in the order in which it gets the room. Those of the first row are written with their names. */
const NAMED = ["alpine_hut", "wilderness_hut", "camp_site", "station", "viewpoint"];
const SERVICES = [...NAMED, "shelter", "drinking_water", "bus_stop", "parking"];
/** Icons of the map for each of them. Those of stations tell what stops there. */
const SERVICE_ICONS: ExpressionSpecification = [
  "match", ["get", "subclass"], ["alpine_hut", "wilderness_hut"], "lodging_11", "camp_site", "campsite_11", "drinking_water", "drinking_water_11", "bus_stop", "bus_11",
  "parking", "parking_11", "viewpoint", VIEWPOINT, "station", ["match", ["get", "class"], "aerialway", "aerialway_11", "railway_11"], "shelter_11",
];

/** Layers of the places that one can point at. */
export const PLACE_LAYERS = ["peak", "poi", "lake-name", "place", "webcams"];

interface StyleOptions {
  palette: Palette;
  locale: Locale;
  units: Units;
  contourTiles: string;
  pitch: number;
  /** Whether the map has no height. */
  flat: boolean;
}

export function createStyle({ palette, locale, units, contourTiles, pitch, flat }: StyleOptions): StyleSpecification {
  const { bare, ink, halo, waterInk, parkInk } = palettes[palette];
  const base = { source: "map" } as const;
  const name: ExpressionSpecification = ["coalesce", ["get", `name:${locale}`], ["get", "name"]];
  const altitude = units === "metric" ? "ele" : "ele_ft";
  const label = { "text-color": ink, "text-halo-color": halo, "text-halo-width": 1.4 };
  const parks = placedBetween(PARKS_ZOOM, FIRST_ZOOM);

  return {
    version: 8,
    // Colors change at once, like the light on them.
    transition: { duration: 0 },
    state: { thickness: { default: thicknessAt(pitch) } },
    // In relief, a globe at any zoom, as a plane has another horizon.
    projection: { type: flat ? "mercator" : "vertical-perspective" },
    glyphs: MAP_FONTS,
    sprite: MAP_ICONS,
    // To change when the map is seen straight from above, or the camera would jump.
    ...(!flat && { terrain: { source: "terrain" } }),
    sources: {
      map: { type: "vector", url: MAP_TILES },
      terrain: relief,
      ...(palette === "satellite" ? { photos: { type: "raster", tiles: [PHOTOS], tileSize: TILE_SIZE, maxzoom: PHOTO_TILES_ZOOM } as const } : {}),
      contours: { type: "vector", tiles: [contourTiles], ...CONTOUR_HEIGHTS },
    },
    layers: [
      // It leaves no hole in the ground, through which the slope behind would show.
      { id: "bare", type: "background", paint: { "background-color": bare } },
      ...(palette === "satellite"
        ? [{ id: "photos", type: "raster", source: "photos", paint: { "raster-fade-duration": 0 } } as const, buildings(palettes.satellite.building)]
        : drawnGround(palettes[palette])),
      {
        ...base, id: "border", type: "line", "source-layer": "boundary", filter: ["<=", ["get", "admin_level"], 2],
        paint: { "line-color": ink, "line-opacity": 0.45, "line-width": 1.2, "line-dasharray": [5, 3] },
      },
      ...railways(ink),
      // Every label comes after the ground, which would otherwise be painted once more for each interruption.
      {
        ...base, id: "lake-name", type: "symbol", "source-layer": "water_name",
        layout: { "text-field": name, "text-font": ITALIC, "text-size": 12, "text-max-width": 7 },
        paint: { ...label, "text-color": waterInk },
      },
      {
        id: "contour-heights", type: "symbol", source: "contours", "source-layer": "contours",
        layout: {
          "symbol-placement": "line", "text-field": ["to-string", ["get", "ele"]], "text-font": FONT, "text-size": 10,
          // Written on the ground, they cannot be read once the map is tilted. They are not even worked out then.
          visibility: ["step", ["global-state", "thickness"], "none", 1, "visible"],
        },
        paint: { "text-color": ink, "text-halo-color": halo, "text-halo-width": 1.2 },
      },
      {
        ...base, id: "peak", type: "symbol", "source-layer": "mountain_peak", minzoom: 10,
        filter: ["all", ["has", "name"], ["in", ["get", "class"], ["literal", ["peak", "volcano", "saddle"]]]],
        layout: {
          // Hikers go through cols, which the summits around would otherwise hide.
          "symbol-sort-key": ["-", ["get", "rank"], ["case", ["==", ["get", "class"], "saddle"], 3, 0]],
          "text-field": [
            "concat", ["case", ["==", ["get", "class"], "saddle"], ")(\n", "▲\n"], name,
            ["case", ["has", altitude], ["concat", "\n", ["to-string", ["get", altitude]], ` ${measuresOf(units).height.unit}`], ""],
          ],
          "text-font": FONT, "text-size": 11.5, "text-anchor": "top", "text-offset": [0, -0.6],
        },
        paint: label,
      },
      {
        ...base, id: "poi", type: "symbol", "source-layer": "poi", minzoom: 12, filter: ["in", ["get", "subclass"], ["literal", SERVICES]],
        layout: {
          "symbol-sort-key": ["index-of", ["get", "subclass"], ["literal", SERVICES]],
          "icon-image": SERVICE_ICONS,
          "text-field": ["match", ["get", "subclass"], NAMED, name, ""],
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
      // It comes and goes with the color of the park, after the places, which would take its room.
      {
        ...base, id: "park-name", type: "symbol", "source-layer": PARK_LAYER, ...parks.zooms,
        filter: ["all", ["==", ["get", "class"], PARK_CLASS], ["==", ["geometry-type"], "Point"]],
        layout: { "symbol-sort-key": ["get", "rank"], "text-field": name, "text-font": BOLD, "text-size": 13, "text-max-width": 8 },
        paint: { ...label, "text-color": parkInk, "text-opacity": parks.opacity },
      },
      {
        ...base, id: "country", type: "symbol", "source-layer": "place", maxzoom: 6, filter: ["==", ["get", "class"], "country"],
        layout: { "text-field": name, "text-font": BOLD, "text-size": 14 }, paint: label,
      },
    ],
  };
}
