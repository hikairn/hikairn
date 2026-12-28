import { type LonLat, toTile } from "@rando/engine";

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
}

export interface Line {
  points: readonly (LonLat | readonly [number, number, number])[];
  distances?: number[];
  levels: (segment: number) => Levels;
}

/** Three bits per level, shifted by one so that unknown is 0. The shader of the trails reads them back. */
const pack = ({ grade, exposure, slope, estimated, coarse, road, minor }: Levels) =>
  (grade + 1) | ((exposure + 1) << 3) | ((slope + 1) << 6) | (estimated ? 1 << 9 : 0) | (coarse ? 1 << 10 : 0) | (road ? 1 << 11 : 0) | (minor ? 1 << 12 : 0);

export const hasExposure = (packed: number) => (packed >> 3) % 8 > 0;

/** Lays lines out for the graphics card, relative to a tile. Both ends have a spare point, as each segment looks at its neighbours. */
export function layOut(lines: Line[], zoom: number, x: number, y: number): Float32Array<ArrayBuffer> {
  const count = lines.reduce((sum, { points }) => sum + points.length, 2);
  const data = new Float32Array(count * POINT_SIZE);
  data[3] = data[(count - 1) * POINT_SIZE + 3] = -1;
  let at = POINT_SIZE;
  lines.forEach(({ points, distances, levels }, line) => points.forEach(([lon, lat], i) => {
    const [px, py] = toTile([lon, lat], zoom);
    data.set([px - x, py - y, distances?.[i] ?? 0, line, i < points.length - 1 ? pack(levels(i)) : 0], at);
    at += POINT_SIZE;
  }));
  return data;
}
