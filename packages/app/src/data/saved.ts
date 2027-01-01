import { type LonLat, type Position, rulerAt, summarize, type Track } from "@hikairn/engine";
import simplify from "simplify-js";
import { type Trace, traceOf } from "./trace.ts";

/** How far a route that the phone follows can be from the real one, in meters. */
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
  /** When it was last changed here, in milliseconds. */
  changed?: number;
  /** The account that it goes to, once it was there. It never goes to the one of someone else. */
  owner?: string;
  /** Whether this account has it as it is. */
  sent?: boolean;
  trace: Trace;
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

/** Id of the hike to do that is made from a walk. They are kept apart, and one can go alone. */
export const againIdOf = (walk: string) => `again-${walk}`;

/** Where they are kept, which is only loaded when it is used. */
export const openSaved = async () => (await import("./database.ts")).saved;

/** Removes the points that do not change the shape. */
export function thin(points: readonly Position[], tolerance = TOLERANCE) {
  const { kx, ky } = rulerAt(points[0]);
  return simplify(
    points.map(([lon, lat]) => ({ x: lon * kx, y: lat * ky })),
    tolerance,
    true,
  ).map(({ x, y }): LonLat => [x / kx, y / ky]);
}
/** Asks the browser never to drop what is kept here when it lacks room. */
export const protect = () => void navigator.storage.persist();

/** What is kept of a hike. One that was recorded or read in a file has its own trace. */
export const describe = (
  track: Track,
  stops: LonLat[] = [],
  trace = traceOf(track),
): Pick<Saved, "trace" | "stops" | "summary"> => ({ trace, stops, summary: summaryOf(track) });

/** What a list tells of a hike. */
export function summaryOf(track: Track): Saved["summary"] {
  const { distance, ascent, descent, grade } = summarize(track);
  return { distance, ascent, descent, grade: grade.level, estimated: grade.unknown > 0 };
}

/** Keeps a hike or a route on this device, or removes it when it is there. */
export async function toggleSaved(id: string, name: string, about: ReturnType<typeof describe>) {
  const { saved, remove } = await import("./database.ts");
  if (await saved.get(id)) await remove(id);
  else await saved.add({ id, name, made: Date.now(), ...about });
  protect();
}
