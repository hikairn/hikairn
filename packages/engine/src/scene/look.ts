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

/**
 * The color to lay on the ground, for it to show as it is in full light, already as weak as what it
 * hides, which comes last.
 */
export function laid(hex: string, look: Look) {
  const hides = parseInt(hex.slice(7), 16) / 255;
  const light = toRgb(hex).map((value) => value ** GAMMA);
  // What the tone does to a light, backward, but for the brightest ones that it holds back.
  const whole = (brightness(light) * GRAY ** (CONTRAST - 1)) ** (1 / CONTRAST);
  const wider = (whole / GRAY) ** (CONTRAST - 1) || 1;
  const color = light.map(
    (value) =>
      ((GRAY * (value / wider / GRAY) ** (1 / CONTRAST)) / exposureOf(look)) ** (1 / GAMMA),
  );
  return [...color.map((value) => value * hides), hides];
}
