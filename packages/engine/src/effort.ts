/** Meters in an hour on the flat, up and down, by the German standard DIN 33466. */
const STANDARD = { flat: 4000, up: 300, down: 500 };
/** Usual pace, in km/h on the flat. */
export const USUAL_PACE = STANDARD.flat / 1000;
/**
 * Milliliters of oxygen per kilogram for a meter walked, a meter climbed and a minute, by the
 * American College of Sports Medicine.
 */
const OXYGEN = { walked: 0.1, climbed: 1.8, minute: 3.5 };
/** Kilocalories that a liter of oxygen gives. */
const OXYGEN_ENERGY = 5;

/** What a walk is made of. Lengths and heights are in meters. */
export interface Way {
  distance: number;
  ascent: number;
  descent: number;
}

/**
 * Hours that a way takes without breaks, at a pace in km/h on the flat. Someone faster on the flat
 * climbs faster too. The longer of the two times counts whole, and the other one for half.
 */
export function hoursOf({ distance, ascent, descent }: Way, pace: number) {
  const flat = distance / STANDARD.flat;
  const vertical = ascent / STANDARD.up + descent / STANDARD.down;
  return ((Math.max(flat, vertical) + Math.min(flat, vertical) / 2) * USUAL_PACE) / pace;
}

/** The pace that gives the time that some walks really took, or `null` without any. */
export function paceOf(walks: (Way & { hours: number })[]) {
  const [usual, real] = [
    walks.reduce((sum, walk) => sum + hoursOf(walk, USUAL_PACE), 0),
    walks.reduce((sum, { hours }) => sum + hours, 0),
  ];
  return usual && real ? (USUAL_PACE * usual) / real : null;
}

/** Energy spent on a walk in kilocalories, for a weight in kilograms. */
export const energyOf = ({ distance, ascent, hours }: Way & { hours: number }, weight: number) =>
  ((OXYGEN.walked * distance + OXYGEN.climbed * ascent + OXYGEN.minute * hours * 60) *
    weight *
    OXYGEN_ENERGY) /
  1000;
