import { FINE, TILE_SIZE } from "@hikairn/engine";
import type { ExpressionSpecification, SourceSpecification, StyleSpecification } from "maplibre-gl";
import { MAP_FONTS, MAP_TILES, PARK_CLASS, PARK_LAYER, RELIEF_TILES } from "../../data/sources.ts";
import type { Locale } from "../../i18n.ts";
import { measuresOf, type Units } from "../../units.ts";
import { FIRST_ZOOM, PARKS_ZOOM, PHOTO_TILES_ZOOM, PLACES_ZOOM } from "../../zooms.ts";
import { CONTOUR_HEIGHTS } from "../contours.ts";
import { placedBetween } from "../fading.ts";
import { PHOTOS } from "../photos.ts";
import { ANTARCTICA, groundOf } from "./ground.ts";
import { thicknessAt, waysOver } from "./lines.ts";
import { type Palette, palettes } from "./palettes.ts";
import { PLACE_ICON, services, shownUnless, shows } from "./places.ts";

export { ARROW, drawIcons } from "./icons.ts";
export { thicknessAt } from "./lines.ts";
export { type Palette, palettes } from "./palettes.ts";
export { kindOf, PLACE_ICON } from "./places.ts";

const FONT = ["Noto Sans Regular"];
const BOLD = ["Noto Sans Bold"];
const ITALIC = ["Noto Sans Italic"];

const relief: SourceSpecification = {
  type: "raster-dem",
  tiles: [RELIEF_TILES],
  encoding: "terrarium",
  tileSize: TILE_SIZE,
  maxzoom: FINE,
};

/** Signs of places are a little smaller from afar, where there are many. */
export const PLACE_SIZE: ExpressionSpecification = [
  "interpolate",
  ["linear"],
  ["zoom"],
  12,
  0.85,
  14,
  1,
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
  hidden: string[];
}

export function createStyle({
  palette,
  locale,
  units,
  contourTiles,
  pitch,
  flat,
  hidden,
}: StyleOptions): StyleSpecification {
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
    state: { thickness: { default: thicknessAt(pitch) }, hidden: { default: hidden } },
    // In relief, a globe at any zoom, as a plane has another horizon.
    projection: { type: flat ? "mercator" : "vertical-perspective" },
    glyphs: MAP_FONTS,
    // To change when the map is seen straight from above, or the camera would jump.
    ...(!flat && { terrain: { source: "terrain" } }),
    sources: {
      map: { type: "vector", url: MAP_TILES },
      terrain: relief,
      ...(palette === "satellite"
        ? {
            photos: {
              type: "raster",
              tiles: [PHOTOS],
              tileSize: TILE_SIZE,
              maxzoom: PHOTO_TILES_ZOOM,
            } as const,
          }
        : { antarctica: ANTARCTICA }),
      contours: { type: "vector", tiles: [contourTiles], ...CONTOUR_HEIGHTS },
    },
    layers: [
      // It leaves no hole in the ground, through which the slope behind would show.
      { id: "bare", type: "background", paint: { "background-color": bare } },
      ...groundOf(palette),
      {
        ...base,
        id: "border",
        type: "line",
        "source-layer": "boundary",
        filter: ["<=", ["get", "admin_level"], 2],
        paint: {
          "line-color": ink,
          "line-opacity": 0.45,
          "line-width": 1.2,
          "line-dasharray": [5, 3],
        },
      },
      ...waysOver(palette === "satellite" ? null : palettes[palette]),
      // Every label comes after the ground, which would otherwise be painted once more for each
      // interruption.
      {
        ...base,
        id: "lake-name",
        type: "symbol",
        "source-layer": "water_name",
        layout: { "text-field": name, "text-font": ITALIC, "text-size": 12, "text-max-width": 7 },
        paint: { ...label, "text-color": waterInk },
      },
      {
        id: "contour-heights",
        type: "symbol",
        source: "contours",
        "source-layer": "contours",
        layout: {
          "symbol-placement": "line",
          "text-field": ["to-string", ["get", "ele"]],
          "text-font": FONT,
          "text-size": 10,
          // Written on the ground, they cannot be read once the map is tilted, so they are left out
          // then.
          visibility: ["step", ["global-state", "thickness"], "none", 1, "visible"],
        },
        paint: { "text-color": ink, "text-halo-color": halo, "text-halo-width": 1.2 },
      },
      {
        ...base,
        id: "peak",
        type: "symbol",
        "source-layer": "mountain_peak",
        minzoom: 10,
        filter: [
          "all",
          ["has", "name"],
          ["in", ["get", "class"], ["literal", ["peak", "volcano", "saddle"]]],
          shows(["get", "class"]),
        ],
        layout: {
          // Hikers go through cols, which the summits around would otherwise hide.
          "symbol-sort-key": [
            "-",
            ["get", "rank"],
            ["case", ["==", ["get", "class"], "saddle"], 3, 0],
          ],
          "text-field": [
            "concat",
            name,
            [
              "case",
              ["has", altitude],
              [
                "concat",
                "\n",
                ["to-string", ["get", altitude]],
                ` ${measuresOf(units).height.unit}`,
              ],
              "",
            ],
          ],
          "text-font": FONT,
          "text-size": 11.5,
          "text-anchor": "top",
          "text-offset": [0, 0.8],
          "icon-image": ["concat", PLACE_ICON, ["get", "class"]],
          "icon-size": PLACE_SIZE,
        },
        paint: label,
      },
      {
        ...base,
        id: "poi",
        type: "symbol",
        "source-layer": "poi",
        minzoom: PLACES_ZOOM,
        filter: services.filter,
        layout: {
          "symbol-sort-key": services.order,
          "icon-image": services.icon,
          "icon-size": PLACE_SIZE,
          "text-field": services.nameOr(name),
          "text-font": BOLD,
          "text-size": 11.5,
          "text-anchor": "top",
          "text-offset": [0, 0.8],
          "text-optional": true,
        },
        paint: label,
      },
      {
        ...base,
        id: "place",
        type: "symbol",
        "source-layer": "place",
        minzoom: 4,
        filter: ["in", ["get", "class"], ["literal", ["city", "town", "village", "hamlet"]]],
        layout: {
          "symbol-sort-key": ["get", "rank"],
          "text-field": name,
          "text-font": [
            "match",
            ["get", "class"],
            ["city", "town"],
            ["literal", BOLD],
            ["literal", FONT],
          ],
          "text-size": ["match", ["get", "class"], "city", 17, "town", 14.5, "village", 12.5, 11],
          "text-max-width": 8,
        },
        paint: label,
      },
      // It comes and goes with the color of the park, after the places, which would take its room.
      {
        ...base,
        id: "park-name",
        type: "symbol",
        "source-layer": PARK_LAYER,
        ...parks.zooms,
        filter: ["all", ["==", ["get", "class"], PARK_CLASS], ["==", ["geometry-type"], "Point"]],
        layout: {
          "symbol-sort-key": ["get", "rank"],
          "text-field": name,
          "text-font": BOLD,
          "text-size": 13,
          "text-max-width": 8,
          visibility: shownUnless("park"),
        },
        paint: { ...label, "text-color": parkInk, "text-opacity": parks.opacity },
      },
      {
        ...base,
        id: "country",
        type: "symbol",
        "source-layer": "place",
        maxzoom: 6,
        filter: ["==", ["get", "class"], "country"],
        layout: { "text-field": name, "text-font": BOLD, "text-size": 14 },
        paint: label,
      },
    ],
  };
}
