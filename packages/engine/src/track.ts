import { modulo } from "./numbers.ts";

export type LonLat = [lon: number, lat: number];
export type Point = [lon: number, lat: number, elevation: number];

export const UNKNOWN = "?";
/** What a column says where something is true. */
export const YES = "1";

/**
 * A line with one character per segment in every column, so tracks stay small as JSON and can be
 * cut, joined and reversed like strings.
 */
export interface Track {
  points: Point[];
  /** SAC scale, 1 to 6, or `UNKNOWN` where nobody graded the way. */
  grade: string;
  /** Worst plausible exposure on each side of the direction of travel, 0 to 4. */
  left: string;
  right: string;
  /** Exposure of the line exactly as mapped, both sides combined. */
  mapped: string;
  /** `YES` where the relief is coarse or ends: it proves the exposure given, but may miss more. */
  coarse: string;
  /** Trail visibility: 1 obvious, 2 needs attention, 3 hard to find. */
  visibility: string;
  /** `YES` where cables or ladders are mapped. */
  equipped: string;
}

/** A mapped way, or the part of it that a map tile holds. */
export interface Trail extends Track {
  id: string;
  name?: string;
  kind: "path" | "track" | "road" | "ferrata";
}

export type Bounds = [west: number, south: number, east: number, north: number];

export function boundsOf(points: readonly (readonly number[])[]): Bounds {
  const bounds: Bounds = [Infinity, Infinity, -Infinity, -Infinity];
  for (const [lon, lat] of points) {
    bounds[0] = Math.min(bounds[0], lon);
    bounds[1] = Math.min(bounds[1], lat);
    bounds[2] = Math.max(bounds[2], lon);
    bounds[3] = Math.max(bounds[3], lat);
  }
  return bounds;
}

/** Middle of a box, wherever the copy of the world that it is in. */
export const centerOf = ([west, south, east, north]: Bounds): LonLat => [
  modulo((west + east) / 2 + 180, 360) - 180,
  (south + north) / 2,
];

export const middleOf = ([lonA, latA]: LonLat, [lonB, latB]: LonLat): LonLat => [
  (lonA + lonB) / 2,
  (latA + latB) / 2,
];

/** Whether two places have the same numbers, as stops that come from the points of trails do. */
export const isSame = (a: LonLat, b: LonLat) => a[0] === b[0] && a[1] === b[1];

const columns = ["grade", "left", "right", "mapped", "coarse", "visibility", "equipped"] as const;

const mapColumns = (value: (column: (typeof columns)[number]) => string) =>
  Object.fromEntries(columns.map((column) => [column, value(column)])) as unknown as Omit<
    Track,
    "points"
  >;

/** Cuts the track between two point indices. Swapped indices reverse it. */
export function slice(track: Track, from: number, to: number): Track {
  if (from <= to) {
    return {
      points: track.points.slice(from, to + 1),
      ...mapColumns((column) => track[column].slice(from, to)),
    };
  }
  const forward = slice(track, to, from);
  const reversed = mapColumns((column) => [...forward[column]].reverse().join(""));
  return {
    ...reversed,
    points: forward.points.reverse(),
    left: reversed.right,
    right: reversed.left,
  };
}

/** Joins tracks that each start where the previous one ends. */
export function join(tracks: Track[]): Track {
  return {
    points: tracks.flatMap(({ points }, i) => (i ? points.slice(1) : points)),
    ...mapColumns((column) => tracks.map((track) => track[column]).join("")),
  };
}

/** The segment that starts at a point, or the last one. */
export const segmentAt = (track: Track, point: number) => Math.min(point, track.grade.length - 1);

/** Level written in a column for a segment, or `null` when it is not known. */
export const levelIn = (column: string, segment: number) =>
  column[segment] === UNKNOWN ? null : +column[segment];

/** Exposure of a segment on its worse side, or `null` when the relief is too coarse to tell. */
export function exposureAt(track: Track, segment: number): number | null {
  const [left, right] = [levelIn(track.left, segment), levelIn(track.right, segment)];
  return left === null || right === null ? (left ?? right) : Math.max(left, right);
}

/** Groups consecutive segments that share the same key. */
export function runs<Key>(
  count: number,
  keyAt: (segment: number) => Key,
): { from: number; to: number; key: Key }[] {
  const result: { from: number; to: number; key: Key }[] = [];
  for (let i = 0; i < count; i++) {
    const key = keyAt(i);
    const last = result.at(-1);
    if (last?.key === key) last.to = i + 1;
    else result.push({ from: i, to: i + 1, key });
  }
  return result;
}
