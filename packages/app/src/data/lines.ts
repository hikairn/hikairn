import { type LonLat, TILE_SIZE, toTile } from "@hikairn/engine";
import type { Hike } from "./hikes.ts";
import { TRAIL_TILES_ZOOM } from "./sources.ts";

/** Numbers stored for each point: position in the tile, line, and levels of the segment that follows. */
export const POINT_SIZE = 4;

export interface Levels {
  grade: number;
  exposure: number;
  slope: number;
  /** Whether it is a band under a hike, in the ink of the map. */
  band?: boolean;
}

export interface Line {
  points: readonly (LonLat | readonly [number, number, number])[];
  levels: (segment: number) => Levels;
}

/** The ways of some hikes. Many hikes share the same ones, which are given once. */
export function waysOf(hikes: Hike[]): LonLat[][] {
  const seen = new Set<string>();
  const ways: LonLat[][] = [];
  for (const { points } of hikes.flatMap(({ lines }) => lines)) {
    let way: LonLat[] = [];
    for (let i = 1; i < points.length; i++) {
      const [from, to] = [points[i - 1], points[i]];
      const key = from < to ? `${from}/${to}` : `${to}/${from}`;
      if (seen.has(key)) {
        way = [];
        continue;
      }
      seen.add(key);
      if (!way.length) ways.push(way = [from]);
      way.push(to);
    }
  }
  return ways;
}

/** Three bits per level, shifted by one so that unknown is 0. The shader of the trails reads them back. */
const pack = ({ grade, exposure, slope, band }: Levels) =>
  (grade + 1) | ((exposure + 1) << 3) | ((slope + 1) << 6) | (band ? 1 << 9 : 0);

/** Longest and shortest segments, in tiles. They follow the bumps of the relief, and tiles give way to finer ones before their corners could be seen. */
const [LONGEST, SHORTEST] = [12 / TILE_SIZE, 8 / TILE_SIZE];
/** The same in the finest tiles, which are also seen from up close and keep every point that they have. */
const [LONGEST_CLOSE, SHORTEST_CLOSE] = [6 / TILE_SIZE, 0];

/** Highest of each level, so that a short passage never disappears. */
const worst = (one: number, other: number) =>
  [7, 7 << 3, 7 << 6].reduce((levels, bits) => levels | Math.max(one & bits, other & bits), (one | other) & ~511);

/**
 * Lays lines out for the graphics card, relative to a tile, in segments short enough to follow the relief and long enough to be seen.
 * Both ends have a spare point, as each segment looks at its neighbours.
 */
export function layOut(lines: Line[], zoom: number, x: number, y: number): Float32Array<ArrayBuffer> {
  const spare = [0, 0, -1, 0];
  const values = [...spare];
  lines.forEach(({ points, levels }, line) => {
    const add = (px: number, py: number, packed: number) => values.push(px - x, py - y, line, packed);
    const last = points.length - 1;
    const [longest, shortest] = zoom < TRAIL_TILES_ZOOM ? [LONGEST, SHORTEST] : [LONGEST_CLOSE, SHORTEST_CLOSE];
    let [fromX, fromY] = toTile([points[0][0], points[0][1]], zoom);
    let packed = 0;
    for (let i = 1; i <= last; i++) {
      packed = worst(packed, pack(levels(i - 1)));
      const [toX, toY] = toTile([points[i][0], points[i][1]], zoom);
      const length = Math.hypot(toX - fromX, toY - fromY);
      if (length < shortest && i < last) continue;
      const pieces = Math.max(1, Math.ceil(length / longest));
      for (let piece = 0; piece < pieces; piece++) {
        const share = piece / pieces;
        add(fromX + (toX - fromX) * share, fromY + (toY - fromY) * share, packed);
      }
      [fromX, fromY, packed] = [toX, toY, 0];
    }
    add(fromX, fromY, 0);
  });
  return new Float32Array([...values, ...spare]);
}
