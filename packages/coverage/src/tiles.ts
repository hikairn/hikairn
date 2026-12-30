import { TILE_SIZE } from "@hikairn/engine";

/** Zoom of the relief that is read. A pixel is about 100 m wide in the Alps. */
export const RELIEF_ZOOM = 9;
/** Pixels of relief across one of a picture. What antennas give is spread much wider than that, as nobody knows exactly where they are. */
export const COARSE = 2;
/** Zoom of the pictures, and pixels across each. Small ones show early what is looked at, and work out little that is not. */
export const ZOOM = RELIEF_ZOOM + 1;
export const SIZE = TILE_SIZE / 2 / COARSE;
/** Pixels worked out around it on each side, so that neighbors agree at their edge. */
export const PAD = 8;

/** One color, as only the chance changes, in red, green and blue. */
export const COLOR = [70, 120, 235] as const;

/** How much of it covers the map where the chance is the best, as the map must still be read under it. */
export const SHOWN = 0.28;

/**
 * A file of antennas serves four tiles of relief, two across, and counts in their pixels: a column, a row and a kind for each antenna, on two bytes each. The address changes
 * with this format, as browsers keep what they had.
 */
export const ANTENNAS = "/antennas/v2/{x}/{y}.bin";
/** Names of the operators, in the order that the kinds count them. */
export const OPERATORS = "/antennas/v2/operators.json";
