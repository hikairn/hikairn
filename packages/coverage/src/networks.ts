/** Generation of each technology that antennas have. */
export const GENERATIONS: Record<string, number> = { GSM: 2, CDMA: 3, UMTS: 3, LTE: 4, NR: 5 };
/**
 * What an antenna is, in one number: its operator, by its place in the list of `OPERATORS`, then
 * its generation, on two bits.
 */
export const kindOf = (operator: number, generation: number) => operator * 4 + generation - 2;
export const operatorOf = (kind: number) => kind >> 2;
export const generationOf = (kind: number) => (kind & 3) + 2;
/** Operators that these numbers can tell apart, on two bytes. */
export const MOST_OPERATORS = 2 ** 14;
