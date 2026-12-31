import { brightness, CONTRAST, GAMMA, GRAY } from "./tone.ts";

/** Red, green and blue from 0 to 1. */
export const toRgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);

/** What the scene has to know of the map that it lights. Colors are those of things in full light. */
export interface Look {
  /** Ground where the map paints nothing. */
  bare: string;
  /** Light of the sky and of the haze, 1 being that of the day. */
  air: number;
  /** Walls and roofs. */
  wall: string;
  /** Ground under deep snow. */
  snow: string;
  /**
   * Color of the contour lines, then at each zoom the heights between two of them and between two
   * of the stronger ones, in meters, and how much they show, up to 1.
   */
  contours: {
    color: string;
    at: (zoom: number) => readonly [every: number, strong: number, shown: number];
  };
}

/** How long to expose the picture for bare ground to show in its own color. */
export function exposureOf({ bare }: Look) {
  const reflected = brightness(toRgb(bare).map((value) => value ** GAMMA));
  return (GRAY / reflected) * (reflected / GRAY) ** (1 / CONTRAST ** 2);
}
