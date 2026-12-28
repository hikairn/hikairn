import type { Look } from "@rando/scene";
import { contoursAt } from "./contours.ts";
import { PHOTO_COLOURS, palettes } from "./style.ts";

const drawn = ({ ground, wood, ice, building, contour }: (typeof palettes)["light"], tone: number, exposed: number): Look =>
  ({ photos: false, tone, exposed, ground, wood, ice, wall: building, contours: { colour: contour, at: contoursAt } });

/** What the scene knows of each map. */
export const looks = {
  light: drawn(palettes.light, 0.3, 1),
  dark: drawn(palettes.dark, 1.3, 1.45),
  photos: { photos: true, tone: 0.5, exposed: 2.2, ...PHOTO_COLOURS },
} satisfies Record<string, Look>;
