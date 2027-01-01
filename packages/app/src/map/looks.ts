import type { Look } from "@hikairn/engine/scene";
import { contoursAt } from "./contours.ts";
import type { Units } from "../units.ts";
import { type Palette, palettes } from "./style/index.ts";

/** What the scene knows of the map with a palette. */
export function lookOf(palette: Palette, units: Units): Look {
  const { bare, building, contour, air } = palettes[palette];
  return { air, bare, wall: building, contours: { color: contour, at: contoursAt(units) } };
}
