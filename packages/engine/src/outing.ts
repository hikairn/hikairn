import { distanceToLine, rulerAt } from "./ruler.ts";
import type { LonLat } from "./track.ts";

/** Positions less exact than this say nothing useful, in meters. */
const VAGUE = 50;
/** Shortest move that is kept, in meters. Someone who stands still seems to wander around. */
export const STEP = 5;
/** How far from the route one can be before it matters, in meters. */
const AWAY = 40;
/** Positions in a row that must be too far before a warning, as a single one can be wrong. */
export const FAR = 3;

/** Where the phone was. The accuracy is in meters, and the time in milliseconds. */
export interface Fix {
  at: LonLat;
  accuracy: number;
  time: number;
}

/** What the phone writes by itself while the app is not shown, in the language of the user. */
export interface OutingTexts {
  recording: string;
  strayed: string;
}

/** A walk being recorded. */
export interface Outing {
  id: string;
  name: string;
  state: "recording" | "paused" | "finished";
  /** Route that is followed. */
  line: LonLat[] | null;
  texts: OutingTexts;
  /** What was walked between pauses. */
  parts: Fix[][];
}

/** Files that the app writes: a hike, or all of them. */
export const FILE_TYPES = { gpx: "application/gpx+xml", json: "application/json" };
export type FileFormat = keyof typeof FILE_TYPES;

/** What the site asks from the app that shows it. */
export type ToPhone =
  | { type: "hello" }
  | ({ type: "start" } & Pick<Outing, "name" | "line" | "texts">)
  | { type: "pause" | "resume" | "finish" }
  /** The outing is safe elsewhere, or not wanted. */
  | { type: "forget"; id: string }
  /** Whether something can be closed by the back button. */
  | { type: "open"; any: boolean }
  | { type: "share"; name: string; format: FileFormat; content: string };

/** What the app answers. */
export type FromPhone =
  | { type: "outing"; outing: Outing | null }
  | { type: "fix"; fix: Fix }
  | { type: "refused" }
  /** The back button was pressed while something was open. */
  | { type: "back" };

/** Whether a position adds something to the walk. */
export function isStep(last: Fix | undefined, { at, accuracy }: Fix) {
  if (accuracy > VAGUE) return false;
  return !last || rulerAt(at).distance(last.at, at) >= Math.max(STEP, accuracy / 2);
}

/** Counts the positions in a row that are surely off the route. Those that may be on it change nothing, and those that are on it start again. */
export function countFar(line: LonLat[], { at, accuracy }: Fix, far: number) {
  const distance = distanceToLine(rulerAt(at), line, at);
  if (distance <= AWAY) return 0;
  return distance - accuracy > AWAY ? far + 1 : far;
}

/** Walked length in meters and time in seconds, without the pauses. */
export function progressOf(parts: Fix[][]) {
  let [distance, seconds] = [0, 0];
  for (const part of parts) {
    if (part.length < 2) continue;
    distance += rulerAt(part[0].at).lineDistance(part.map(({ at }) => at));
    seconds += (part.at(-1)!.time - part[0].time) / 1000;
  }
  return { distance, seconds };
}
