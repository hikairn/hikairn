/** Pixels across a picture, as across the tile of relief under it, then zooms that have some. At the last one, a pixel is about 100 m wide in the Alps. */
export const SIZE = 512;
export const [FIRST, LAST] = [4, 9];/** Pixels worked out around it on each side, so that neighbours agree at their edge. */
export const PAD = 32;

/** One colour, as only the chance changes, in red, green and blue. */
export const COLOUR = [70, 120, 235] as const;

/** A file of antennas serves the four pictures of the next zoom: a column and a row for each antenna, on two bytes each. */
export const ANTENNAS = "/antennas/{z}/{x}/{y}.bin";
