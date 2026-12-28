import { brightness } from "./air.ts";
import { CONTRAST, GREY } from "./tone.ts";

/** Red, green and blue from 0 to 1. */
export const toRgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);

/** What the scene has to know of the map that it lights. Colours are those of things in full light. */
export interface Look {
  /** Ground where the map paints nothing. */
  biomes: { bare: string; plants: string; desert: string; ice: string };
  /** Light of the sky and of the haze, 1 being that of the day. */
  air: number;
  /** Walls and roofs. */
  wall: string;
  /** Colour of the contour lines, and heights between two of them, then between two of the stronger ones, at each zoom, in metres. */
  contours?: { colour: string; at: (zoom: number) => readonly [every: number, strong: number] | undefined };
}

/** Share of the light that bare ground sends back, and how long to expose it so that it shows in its own colour. */
export function usualOf({ biomes: { bare } }: Look) {
  const reflected = brightness(toRgb(bare).map((value) => value ** 2.2));
  return { reflected, exposed: (GREY / reflected) * (reflected / GREY) ** (1 / CONTRAST ** 2) };
}
