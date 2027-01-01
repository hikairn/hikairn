import CheapRuler from "cheap-ruler";
import type { LonLat } from "./track.ts";

export type Position = readonly [lon: number, lat: number, ...rest: number[]];

/** Measures in meters around a place. */
export const rulerAt = ([, lat]: Position) => new CheapRuler(lat, "meters");

export const distanceToLine = (ruler: CheapRuler, line: LonLat[], place: LonLat) =>
  ruler.distance(ruler.pointOnLine(line, place).point, place);

/**
 * Distance from the start to every point, in meters. Each segment is measured where it is, as a
 * degree is not as wide at both ends of a long walk.
 */
export function distancesAlong(points: readonly Position[]): number[] {
  const distances = [0];
  for (let i = 1; i < points.length; i++) {
    const [[lonA, latA], [lonB, latB]] = [points[i - 1], points[i]];
    distances.push(distances[i - 1] + rulerAt(points[i]).distance([lonA, latA], [lonB, latB]));
  }
  return distances;
}

export const lengthOf = (points: readonly Position[]) => distancesAlong(points).at(-1)!;
