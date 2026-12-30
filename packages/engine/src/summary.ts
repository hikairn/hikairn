import { distancesAlong } from "./ruler.ts";
import { exposureAt, ORIGIN, type Track, UNKNOWN, YES } from "./track.ts";

/** Climbs smaller than this, in meters, are treated as noise. */
const CLIMB_THRESHOLD = 5;
/** Meters in an hour on the flat, up and down, by the German standard DIN 33466. */
const PACE = { flat: 4000, up: 300, down: 500 };
/** Milliliters of oxygen per kilogram for a meter walked, a meter climbed and a minute, by the American College of Sports Medicine. */
const OXYGEN = { walked: 0.1, climbed: 1.8, minute: 3.5 };
/** Kilocalories that a liter of oxygen gives. */
const OXYGEN_ENERGY = 5;

/** Stretch of consecutive segments, by point index. The length is in meters. */
export interface Passage {
  from: number;
  to: number;
  length: number;
}

/** Heights and lengths are in meters. */
export interface Summary {
  distance: number;
  ascent: number;
  descent: number;
  highest: number;
  /** Walking time in hours, without breaks. */
  hours: number;
  grade: {
    level: number;
    length: number;
    longest: Passage;
    /** Part of the distance whose grade is a guess, from 0 to 1. */
    estimated: number;
    doubtful: number;
  };
  exposure: {
    /** `null` when the relief is too coarse everywhere. */
    level: number | null;
    /** Level if the mapped line is exact. */
    mapped: number | null;
    longest: Passage | null;
    side: "left" | "right" | "both" | null;
    /** Length at that level. */
    length: number;
    unknown: number;
    /** Whether part of the way could be more exposed than what the relief shows. */
    atLeast: boolean;
  };
  /** Hardest visibility on the way, or `null` when nothing is mapped. */
  visibility: number | null;
  visibilityUnknown: number;
  equipped: number;
}

/** Distance from the start to every point, in meters. */
export const distancesOf = ({ points }: Track) => distancesAlong(points);

/** The longer of the two times counts whole, and the other one for half. */
function walkingHours(distance: number, ascent: number, descent: number): number {
  const flat = distance / PACE.flat;
  const vertical = ascent / PACE.up + descent / PACE.down;
  return Math.max(flat, vertical) + Math.min(flat, vertical) / 2;
}

/** Energy spent on a walk in kilocalories, for a weight in kilograms. */
export const energyOf = ({ distance, ascent, hours }: Pick<Summary, "distance" | "ascent" | "hours">, weight: number) =>
  ((OXYGEN.walked * distance + OXYGEN.climbed * ascent + OXYGEN.minute * hours * 60) * weight * OXYGEN_ENERGY) / 1000;

export function climbs(elevations: number[]) {
  let [ascent, descent, reference] = [0, 0, elevations[0]];
  for (const elevation of elevations) {
    const change = elevation - reference;
    if (Math.abs(change) < CLIMB_THRESHOLD) continue;
    if (change > 0) ascent += change;
    else descent -= change;
    reference = elevation;
  }
  return { ascent, descent };
}

function highestOf(column: string): number | null {
  const known = [...column].filter((level) => level !== UNKNOWN);
  return known.length ? known.reduce((max, level) => Math.max(max, +level), 0) : null;
}

export function summarize(track: Track): Summary {
  const distances = distancesOf(track);
  const distance = distances.at(-1)!;
  const segments = Array.from(track.grade, (_, i) => i);
  const lengthOf = (test: (segment: number) => boolean) =>
    segments.reduce((sum, i) => (test(i) ? sum + distances[i + 1] - distances[i] : sum), 0);
  const longest = (test: (segment: number) => boolean) => {
    let best: Passage = { from: 0, to: 0, length: 0 };
    let from = 0;
    segments.forEach((i) => {
      if (!test(i)) from = i + 1;
      const length = distances[i + 1] - distances[from];
      if (length > best.length) best = { from, to: i + 1, length };
    });
    return best;
  };

  const elevations = track.points.map((point) => point[2]);
  const { ascent, descent } = climbs(elevations);
  const grade = highestOf(track.grade)!;
  const exposure = [track.left, track.right].map(highestOf).reduce((a, b) => (a === null || b === null ? a ?? b : Math.max(a, b)));
  const exposed = (side: "left" | "right") => exposure !== null && exposure > 0 && track[side].includes(String(exposure));

  return {
    distance,
    ascent,
    descent,
    highest: elevations.reduce((a, b) => Math.max(a, b)),
    hours: walkingHours(distance, ascent, descent),
    grade: {
      level: grade,
      length: lengthOf((i) => +track.grade[i] === grade),
      longest: longest((i) => +track.grade[i] === grade),
      estimated: lengthOf((i) => track.source[i] === ORIGIN.estimated) / distance,
      doubtful: lengthOf((i) => track.source[i] === ORIGIN.doubtful),
    },
    exposure: {
      level: exposure,
      mapped: highestOf(track.mapped),
      longest: exposure === null ? null : longest((i) => exposureAt(track, i) === exposure),
      side: exposed("left") && exposed("right") ? "both" : exposed("left") ? "left" : exposed("right") ? "right" : null,
      length: lengthOf((i) => exposureAt(track, i) === exposure),
      unknown: lengthOf((i) => exposureAt(track, i) === null),
      atLeast: track.coarse.includes(YES),
    },
    visibility: highestOf(track.visibility),
    visibilityUnknown: lengthOf((i) => track.visibility[i] === UNKNOWN),
    equipped: lengthOf((i) => track.equipped[i] === YES),
  };
}
