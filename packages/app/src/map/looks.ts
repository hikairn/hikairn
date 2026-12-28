import type { Look } from "@rando/scene";
import { contoursAt } from "./contours.ts";
import { palettes, type Theme } from "./style.ts";

const look = ({ bare, plants, desert, ice, building, contour }: (typeof palettes)[Theme], air: number): Look =>
  ({ air, biomes: { bare, plants, desert, ice }, wall: building, contours: { colour: contour, at: contoursAt } });

/** What the scene knows of the map in each theme. */
export const looks: Record<Theme, Look> = { light: look(palettes.light, 1), dark: look(palettes.dark, 0.15) };
