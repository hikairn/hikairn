/** The remainder, never below 0. */
export const modulo = (value: number, by: number) => ((value % by) + by) % by;
/** The value, or the bound that it goes past. */
export const clamp = (value: number, least = 0, most = 1) => Math.min(Math.max(value, least), most);
export const mix = (from: number, to: number, share: number) => from + (to - from) * share;
/** What is between four values, from the two above to the two below. */
export const mixFour = (a: number, b: number, c: number, d: number, across: number, down: number) =>
  mix(mix(a, b, across), mix(c, d, across), down);
export const radians = (degrees: number) => (degrees * Math.PI) / 180;
export const degrees = (radians: number) => (radians * 180) / Math.PI;
/** How many of these rising limits a value reaches. */
export const stepOf = (value: number, limits: readonly number[]) =>
  limits.filter((limit) => value >= limit).length;
