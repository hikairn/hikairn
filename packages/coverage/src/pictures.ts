/** What the pictures of the reception are, for those who draw them and those who show them. */

/** Pixels across a picture, then zooms that have some. At the last one, a pixel is about 100 m wide in the Alps. */
export const SIZE = 1024;
export const [FIRST, LAST] = [3, 8];
/** Colours from the best reception to the weakest, as red, green, blue and opacity from 0 to 255. One hue, as only the chance changes. */
export const COLOURS = [[70, 120, 235, 255], [70, 120, 235, 150], [70, 120, 235, 70]] as const;
