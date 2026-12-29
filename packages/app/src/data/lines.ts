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

/**
 * Lays lines out for the graphics card, relative to a tile, in segments short enough to follow the relief.
 * Both ends have a spare point, as each segment looks at its neighbours.
 */
export function layOut(lines: Line[], zoom: number, x: number, y: number): Float32Array<ArrayBuffer> {
  const spare = [0, 0, 0, -1, 0];
  const values = [...spare];
  lines.forEach(({ points, distances, levels }, line) => {
    const places = points.map(([lon, lat]) => toTile([lon, lat], zoom));
    places.forEach(([px, py], i) => {
      const [nextX, nextY] = places[i + 1] ?? [px, py];
      const pieces = Math.max(1, Math.ceil(Math.hypot(nextX - px, nextY - py) / LONGEST));
      const [distance, next] = [distances?.[i] ?? 0, distances?.[i + 1] ?? distances?.[i] ?? 0];
      const packed = i < places.length - 1 ? pack(levels(i)) : 0;
      for (let piece = 0; piece < pieces; piece++) {
        const share = piece / pieces;
        values.push(px + (nextX - px) * share - x, py + (nextY - py) * share - y, distance + (next - distance) * share, line, packed);
      }
    });
  });
  return new Float32Array([...values, ...spare]);
}
