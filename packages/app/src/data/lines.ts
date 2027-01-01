import { distancesOf, type LonLat, mix, TILE_SIZE, toTile, type Track } from "@hikairn/engine";
import { CLOSED, type ColorMode, levelAt } from "../colors.ts";
import simplify from "simplify-js";
import type { Hike } from "./hikes.ts";
import { TRAIL_TILES_ZOOM } from "../zooms.ts";

/**
 * Numbers stored for each point: position in the tile, line, and levels of the segment that
 * follows.
 */
export const POINT_SIZE = 4;

export interface Levels extends Record<ColorMode, number> {
  /** Whether it is a band under a hike, in the ink of the map. */
  band?: boolean;
}

export interface Line {
  points: readonly (LonLat | readonly [number, number, number])[];
  levels: (segment: number) => Levels;
}

/** The lines of some hikes. Many hikes share the same ones, which are given once. */
export const linesOf = (hikes: Hike[]) => [...new Set(hikes.flatMap(({ lines }) => lines))];

/** A line whose ratings are not known. */
export const UNRATED: Levels = { grade: -1, exposure: -1, slope: -1 };

/** One where nobody may walk, whatever its ratings. */
export const FORBIDDEN: Levels = { grade: CLOSED, exposure: CLOSED, slope: CLOSED };

/** A track with its ratings. */
export function ratedLine(track: Track): Line {
  const distances = distancesOf(track);
  const level = (segment: number, mode: ColorMode) => levelAt(track, segment, mode, distances);
  return {
    points: track.points,
    levels: (i) => ({
      grade: level(i, "grade"),
      exposure: level(i, "exposure"),
      slope: level(i, "slope"),
    }),
  };
}

/** What is kept of a track while its ends are being cut, in meters from its start. */
export type Kept = [from: number, to: number];

/** The line of a track in two: what is kept of it, then its ends that are being cut. */
export function keptLines(track: Track, [from, to]: Kept): [kept: Line[], cut: Line[]] {
  const { points, levels } = ratedLine(track);
  const distances = distancesOf(track);
  const first = distances.findIndex((distance) => distance > from) - 1;
  const last = distances.findLastIndex((distance) => distance < to) + 1;
  const part = (start: number, end: number): Line => ({
    points: points.slice(start, end + 1),
    levels: (i) => levels(start + i),
  });
  return [
    [part(first, last)],
    [part(0, first), part(last, points.length - 1)].filter((line) => line.points.length > 1),
  ];
}

/**
 * Where each level is in the packed number, on three bits, then the bit that tells a band. The
 * shader of the trails reads them back.
 */
export const SHIFTS: Record<ColorMode, number> = { grade: 0, exposure: 3, slope: 6 };
export const [LEVEL_BITS, BAND_BIT] = [0b111, 1 << 9];
const MASKS = Object.values(SHIFTS).map((shift) => LEVEL_BITS << shift);
const LEVELS_MASK = MASKS.reduce((all, mask) => all | mask);

/** Shifted by one, so that unknown is 0. */
const pack = ({ grade, exposure, slope, band }: Levels) =>
  ((grade + 1) << SHIFTS.grade) |
  ((exposure + 1) << SHIFTS.exposure) |
  ((slope + 1) << SHIFTS.slope) |
  (band ? BAND_BIT : 0);

/**
 * Longest segments, in tiles, short enough to follow the bumps of the relief. The finest tiles are
 * also seen from up close.
 */
const [LONGEST, LONGEST_CLOSE] = [12 / TILE_SIZE, 6 / TILE_SIZE];
/**
 * How far a line may leave its real course, in tiles. Lines on the same way then stay together,
 * wherever each one starts.
 */
const TOLERANCE = 0.5 / TILE_SIZE;

/** Highest of each level, so that a short passage never disappears. */
const worst = (one: number, other: number) =>
  MASKS.reduce(
    (levels, bits) => levels | Math.max(one & bits, other & bits),
    (one | other) & ~LEVELS_MASK,
  );

/**
 * Lays lines out for the graphics card, relative to a tile, in segments short enough to follow the
 * relief. Both ends have a spare point, as each segment looks at its neighbors.
 */
export function layOut(
  lines: Line[],
  zoom: number,
  x: number,
  y: number,
): Float32Array<ArrayBuffer> {
  const spare = [0, 0, -1, 0];
  const values = [...spare];
  lines.forEach(({ points, levels }, line) => {
    const add = (px: number, py: number, packed: number) =>
      values.push(px - x, py - y, line, packed);
    const course = points.map(([lon, lat], at) => {
      const [px, py] = toTile([lon, lat], zoom);
      return { x: px, y: py, at };
    });
    const finest = zoom >= TRAIL_TILES_ZOOM;
    const kept = finest ? course : (simplify(course, TOLERANCE, true) as typeof course);
    for (let i = 1; i < kept.length; i++) {
      const [from, to] = [kept[i - 1], kept[i]];
      let packed = 0;
      for (let segment = from.at; segment < to.at; segment++)
        packed = worst(packed, pack(levels(segment)));
      const pieces = Math.max(
        1,
        Math.ceil(Math.hypot(to.x - from.x, to.y - from.y) / (finest ? LONGEST_CLOSE : LONGEST)),
      );
      for (let piece = 0; piece < pieces; piece++)
        add(mix(from.x, to.x, piece / pieces), mix(from.y, to.y, piece / pieces), packed);
    }
    const end = kept.at(-1)!;
    add(end.x, end.y, 0);
  });
  values.push(...spare);
  return new Float32Array(values);
}
