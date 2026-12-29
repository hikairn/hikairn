import { TILE_SIZE } from "@hikairn/engine";

/** Pixels across a picture, as across the tile of relief under it, then the zoom of all of them. A pixel is about 100 m wide in the Alps. */
export const SIZE = TILE_SIZE;
export const ZOOM = 9;
/** Pixels worked out around it on each side, so that neighbours agree at their edge. */
export const PAD = 32;

/** One colour, as only the chance changes, in red, green and blue. */
export const COLOUR = [70, 120, 235] as const;

/** How much of it covers the map where the chance is the best, as the map must still be read under it. */
export const SHOWN = 0.28;

/** A file of antennas serves four pictures, two across: a column and a row for each antenna, on two bytes each. */
export const ANTENNAS = "/antennas/{x}/{y}.bin";
