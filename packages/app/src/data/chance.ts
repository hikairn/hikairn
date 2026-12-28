/** The same number for the same pixel, from 0 to 1. */
export const chance = (i: number) => (Math.imul(i + 1, 2_654_435_761) >>> 16) / 65_536;
