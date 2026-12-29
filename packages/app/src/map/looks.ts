import type { Look } from "@rando/engine/scene";
import { contoursAt } from "./contours.ts";
import { type Palette, palettes } from "./style.ts";

const look = ({ bare, ice, building, contour, air }: (typeof palettes)[Palette]): Look =>
  ({ air, bare, ice, wall: building, contours: { colour: contour, at: contoursAt } });

/** What the scene knows of the map with each palette. */
export const looks: Record<Palette, Look> = { light: look(palettes.light), dark: look(palettes.dark), satellite: look(palettes.satellite) };
