import type { Look } from "@rando/scene";
import { contoursAt } from "./contours.ts";
import { palettes, type Theme } from "./style.ts";

const lookOf = ({ ground, leaves, ice, building, contour }: (typeof palettes)[Theme], tone: number, exposed: number): Look =>
  ({ tone, exposed, ground, leaves, ice, wall: building, contours: { colour: contour, at: contoursAt } });

/** What the scene knows of the map in each theme. */
export const looks: Record<Theme, Look> = { light: lookOf(palettes.light, 0.3, 1), dark: lookOf(palettes.dark, 1.3, 1.45) };
