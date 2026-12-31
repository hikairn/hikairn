import { decode, encode } from "@googlemaps/polyline-codec";
import { type LonLat, rulerAt, summarize, type Track } from "@hikairn/engine";
import simplify from "simplify-js";

/** How far a saved line can be from the real one, in meters. */
const TOLERANCE = 2;

/**
 * A hike kept on this device. Its ratings are worked out again when it is opened, so it only weighs
 * a few kilobytes.
 */
export interface Saved {
  /** Its number for a marked hike, so that it is only kept once. */
  id: string;
  name: string;
  /** When it was saved, in milliseconds. */
  made: number;
  /** Its line, written by `packLine`. */
  line: string;
  /**
   * Whether it was walked and recorded. Only its hours then count, as those of a plan depend on the
   * pace.
   */
  outing?: boolean;
  /** Points of a route, which can then be changed again. */
  stops: LonLat[];
  /** Its grade is `null` when nobody graded any of it, and `estimated` when a part has none. */
  summary: {
    distance: number;
    ascent: number;
    descent: number;
    hours?: number;
    grade: number | null;
    estimated: boolean;
  };
}

/** Where they are kept, which is only loaded when it is used. */
export const openSaved = async () => (await import("./database.ts")).saved;

/** Removes the points that do not change the shape. */
export function thin(points: Track["points"]) {
  const { kx, ky } = rulerAt(points[0]);
  return simplify(
    points.map(([lon, lat]) => ({ x: lon * kx, y: lat * ky })),
    TOLERANCE,
    true,
  ).map(({ x, y }): LonLat => [x / kx, y / ky]);
}
/** Encodes these points as text. */
const packLine = (points: Track["points"]) => encode(thin(points).map(([lon, lat]) => [lat, lon]));
export const unpackLine = (line: string) => decode(line).map(([lat, lon]): LonLat => [lon, lat]);

/** Asks the browser never to drop what is kept here when it lacks room. */
export const protect = () => void navigator.storage.persist();

/** Keeps a hike or a route on this device, or removes it when it is there. */
export async function toggleSaved(id: string, name: string, track: Track, stops: LonLat[] = []) {
  const saved = await openSaved();
  if (await saved.get(id)) await saved.delete(id);
  else await saved.add({ id, name, made: Date.now(), ...describe(track, stops) });
  protect();
}

/** What is written of a hike. */
export function describe(track: Track, stops: LonLat[]): Pick<Saved, "line" | "stops" | "summary"> {
  const { distance, ascent, descent, grade } = summarize(track);
  return {
    line: packLine(track.points),
    stops,
    summary: { distance, ascent, descent, grade: grade.level, estimated: grade.unknown > 0 },
  };
}
