import CheapRuler from "cheap-ruler";
import type { LonLat } from "./track.ts";

type Position = readonly [lon: number, lat: number, ...rest: number[]];

/** Measures in metres around a place. */
export const rulerAt = ([, lat]: Position) => new CheapRuler(lat, "meters");

export const distanceToLine = (ruler: CheapRuler, line: LonLat[], place: LonLat) => ruler.distance(ruler.pointOnLine(line, place).point, place);

/** Distance from the start to every point, in metres. */
export function distancesAlong(points: readonly Position[], ruler = rulerAt(points[0])): number[] {
  const distances = [0];
  for (let i = 1; i < points.length; i++) {
    const [[lonA, latA], [lonB, latB]] = [points[i - 1], points[i]];
    distances.push(distances[i - 1] + ruler.distance([lonA, latA], [lonB, latB]));
  }
  return distances;
}
