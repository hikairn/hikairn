import { ramp } from "./colours.ts";

/** A cairn of three stones in the first colours of the ramp, from the top one to the one on the ground, in a square of 100. */
export const STONES = [
  "M36 24C36 13 45 9 55 10C66 11 71 18 70 25C69 32 61 34 52 33C43 32 36 31 36 24Z",
  "M19 48C19 39 31 37 45 37C61 37 75 40 75 49C75 58 63 61 47 61C31 61 19 58 19 48Z",
  "M8 77C8 66 26 65 50 65C76 65 92 68 92 78C92 89 75 91 50 91C26 91 8 89 8 77Z",
].map((path, i) => ({ path, colour: ramp[i] }));

interface Options {
  /** One colour for all the stones. */
  colour?: string;
  background?: string;
  /** Part of the width that the cairn takes. */
  share?: number;
}

/** The logo as a file. */
export function drawLogo({ colour, background, share = 1 }: Options = {}) {
  const size = 100 / share;
  const start = 50 - size / 2;
  const ground = background ? `<rect x="${start}" y="${start}" width="${size}" height="${size}" fill="${background}"/>` : "";
  const stones = STONES.map((stone) => `<path fill="${colour ?? stone.colour}" d="${stone.path}"/>`).join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${start} ${start} ${size} ${size}">${ground}${stones}</svg>`;
}
