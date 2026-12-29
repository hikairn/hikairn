import { type LonLat, TILE_SIZE, toTile } from "@rando/engine";

/** Numbers stored for each point: position in the tile, distance along the line in metres, line, and levels of the segment that follows. */
export const POINT_SIZE = 5;

export interface Levels {
  grade: number;
  exposure: number;
  slope: number;
  /** Whether the grade comes from the relief and not from the map. */
  estimated?: boolean;
  /** Whether the exposure could be higher. */
  coarse?: boolean;
  /** Whether it is a road between trails. */
  road?: boolean;
  /** Whether it only shows up close, as only the finest tiles have it. */
  minor?: boolean;
  /** Whether it is a band under a hike, in the ink of the map. */
  band?: boolean;
}

export interface Line {
  points: readonly (LonLat | readonly [number, number, number])[];
  distances?: number[];
  levels: (segment: number) => Levels;
}

/** Three bits per level, shifted by one so that unknown is 0. The shader of the trails reads them back. */
const pack = ({ grade, exposure, slope, estimated, coarse, road, minor, band }: Levels) =>
  (grade + 1) | ((exposure + 1) << 3) | ((slope + 1) << 6) | (estimated ? 1 << 9 : 0) | (coarse ? 1 << 10 : 0) | (road ? 1 << 11 : 0) | (minor ? 1 << 12 : 0) | (band ? 1 << 13 : 0);

export const hasExposure = (packed: number) => (packed >> 3) % 8 > 0;

/** Longest segment, in tiles. It is three pixels of the relief: a longer one would cut straight through the bumps on its way. */
const LONGEST = 3 / TILE_SIZE;
/** Shortest segment, in tiles. Tiles give way to finer ones before anything smaller could be seen. */
const SHORTEST = 2 / TILE_SIZE;
/** Zoom of the finest tiles, which show at any closer zoom, with every point that they have. */
export const LAST_ZOOM = 14;

/** Highest of each level, so that a short passage never disappears. */
const worst = (one: number, other: number) =>
  [7, 7 << 3, 7 << 6].reduce((levels, bits) => levels | Math.max(one & bits, other & bits), (one | other) & ~511);

/**
 * Lays lines out for the graphics card, relative to a tile, in segments short enough to follow the relief and long enough to be seen.
 * Both ends have a spare point, as each segment looks at its neighbours.
 */
export function layOut(lines: Line[], zoom: number, x: number, y: number): Float32Array<ArrayBuffer> {
  const spare = [0, 0, 0, -1, 0];
  const values = [...spare];
  lines.forEach(({ points, distances, levels }, line) => {
    const add = (px: number, py: number, distance: number, packed: number) => values.push(px - x, py - y, distance, line, packed);
    const last = points.length - 1;
    const shortest = zoom < LAST_ZOOM ? SHORTEST : 0;
    let [fromX, fromY] = toTile([points[0][0], points[0][1]], zoom);
    let from = distances?.[0] ?? 0;
    let packed = 0;
    for (let i = 1; i <= last; i++) {
      packed = worst(packed, pack(levels(i - 1)));
      const [toX, toY] = toTile([points[i][0], points[i][1]], zoom);
      const length = Math.hypot(toX - fromX, toY - fromY);
      if (length < shortest && i < last) continue;
      const to = distances?.[i] ?? 0;
      const pieces = Math.max(1, Math.ceil(length / LONGEST));
      for (let piece = 0; piece < pieces; piece++) {
        const share = piece / pieces;
        add(fromX + (toX - fromX) * share, fromY + (toY - fromY) * share, from + (to - from) * share, packed);
      }
      [fromX, fromY, from, packed] = [toX, toY, to, 0];
    }
    add(fromX, fromY, from, 0);
  });
  return new Float32Array([...values, ...spare]);
}
