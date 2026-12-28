import type { Look } from "@rando/scene";
import { contoursAt } from "./contours.ts";
import { colours, type Theme } from "./style.ts";

/** How long each theme exposes the same landscape. */
const EXPOSED: Record<Theme, number> = { light: 2, dark: 1 };

/** What the scene knows of the map. */
export const lookOf = (theme: Theme): Look =>
  ({ exposed: EXPOSED[theme], leaves: "#4a5c38", rock: "#8d8880", ice: "#eff3f7", wall: colours.building, contours: { colour: colours.contour, at: contoursAt } });
