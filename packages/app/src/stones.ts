import { ramp } from "./colours.ts";

/** How each stone comes on the one under it: it shows while it falls, from a height in the square of the drawing. Times are in milliseconds. */
export const FALL = { every: 150, duration: 300, height: 8, easing: [0.25, 0.1, 0.25, 1] } as const;

/** Side of the logo when it stands alone, in pixels of the page or of the phone. */
export const LOGO_SIZE = 96;

/** A cairn of three stones in the first colours of the ramp, from the top one to the one on the ground, in a square of 100. The ground comes first. */
export const STONES = [
  "M36 24C36 13 45 9 55 10C66 11 71 18 70 25C69 32 61 34 52 33C43 32 36 31 36 24Z",
  "M19 48C19 39 31 37 45 37C61 37 75 40 75 49C75 58 63 61 47 61C31 61 19 58 19 48Z",
  "M8 77C8 66 26 65 50 65C76 65 92 68 92 78C92 89 75 91 50 91C26 91 8 89 8 77Z",
].map((path, i, { length }) => ({ path, colour: ramp[i], delay: (length - 1 - i) * FALL.every }));

interface Options {
  stones?: typeof STONES;
  /** One colour for all the stones. */
  colour?: string;
  background?: string;
  /** Part of the width that the cairn takes. */
  share?: number;
}

/** The logo as a file. */
export function drawLogo({ stones = STONES, colour, background, share = 1 }: Options = {}) {
  const size = 100 / share;
  const start = 50 - size / 2;
  const ground = background ? `<rect x="${start}" y="${start}" width="${size}" height="${size}" fill="${background}"/>` : "";
  const paths = stones.map((stone) => `<path fill="${colour ?? stone.colour}" d="${stone.path}"/>`).join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${start} ${start} ${size} ${size}">${ground}${paths}</svg>`;
}
