import { brightness } from "./air.ts";

/** Red, green and blue from 0 to 1. */
export const toRgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);

/** What the scene has to know of the map that it lights. */
export interface Look {
  /** Whether the map shows photos, which hold the light they were taken in. */
  photos: boolean;
  /**
   * Maps and photos are brightened to be pleasant, up to showing grass or rock almost as pale as ice. This takes it back, for the ground
   * to send back the light that it really does: 1 changes nothing, less darkens middle tones, while black and white stay as they are.
   */
  tone: number;
  /** How long a usual view is exposed. */
  exposed: number;
  /** Usual colours of the ground, of woods, of ice and of walls. */
  ground: string;
  wood: string;
  ice: string;
  wall: string;
  /** Colour of the contour lines, and heights between two of them, then between two of the stronger ones, at each zoom, in metres. */
  contours?: { colour: string; at: (zoom: number) => readonly [every: number, strong: number] | undefined };
}

/** Share of the light that the usual ground sends back. */
export function brightnessOf({ tone, ground }: Look) {
  const own = brightness(toRgb(ground).map((value) => value ** 2.2));
  return (own * tone) / (1 + (tone - 1) * own);
}

/** The same for real ground, as photos show it. */
const REAL = 0.0506;

/**
 * Light of the air and of the sky beside that of the ground. Nothing to choose for photos, as both are true. A drawn map is paler or
 * darker than any ground, and haze is seen by its contrast with it, so there it follows a part of the difference.
 */
export const airOver = (look: Look) => (brightnessOf(look) / REAL) ** 0.375;
