/** Antennas that count for the reception. */
export interface Networks {
  /** Generation of the oldest ones: 4 for 4G and later. */
  least: number;
  /** Names of their operators, or none for all of them. */
  operators: string[];
}

/** Older antennas close one after the other, and all operators count for an emergency call. */
export const USUAL_NETWORKS: Networks = { least: 4, operators: [] };
