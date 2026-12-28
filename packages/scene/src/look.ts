/** Red, green and blue from 0 to 1. */
export const toRgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);

/** What the scene has to know of the map that it lights. Colours are those of real things in full light. */
export interface Look {
  /** How long a usual view is exposed. */
  exposed: number;
  leaves: string;
  /** Rock that shows where the ground is too steep to hold anything else. */
  rock: string;
  ice: string;
  /** Walls and roofs. */
  wall: string;
  /** Colour of the contour lines, and heights between two of them, then between two of the stronger ones, at each zoom, in metres. */
  contours?: { colour: string; at: (zoom: number) => readonly [every: number, strong: number] | undefined };
}
