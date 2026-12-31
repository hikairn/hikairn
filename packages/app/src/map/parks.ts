import { TILE_SIZE } from "@hikairn/engine";
import { type CoverSource, toRgb } from "@hikairn/engine/scene";
import { workshop } from "../data/workshop.ts";
import { FIRST_ZOOM, PARK_TILES_ZOOM, PARKS_ZOOM } from "../zooms.ts";
import { shownAt } from "./fading.ts";
import { type Palette, palettes } from "./style/index.ts";

/** National parks, laid on the ground in the color of a palette. */
export const parksOf = (palette: Palette): CoverSource => ({
  turn: "parks",
  shownAt: (zoom) => shownAt(zoom, PARKS_ZOOM, FIRST_ZOOM),
  inside: 0.25,
  limit: 0.8,
  color: toRgb(palettes[palette].park),
  zoom: PARK_TILES_ZOOM,
  size: TILE_SIZE,
  picture: (x, y) => workshop.parks(x, y),
});
