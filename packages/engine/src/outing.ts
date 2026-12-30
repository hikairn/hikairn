import { distanceToLine, rulerAt } from "./ruler.ts";
import type { LonLat } from "./track.ts";

/** Positions less exact than this say nothing useful, in meters. */
const VAGUE = 50;
/** Shortest move that is kept, in meters. Someone who stands still seems to wander around. */
export const STEP = 5;
/** How far from the route one can be before it matters, in meters, until the user chooses. */
export const AWAY = 40;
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
  /** How far from it one can go without a warning, in meters, or `null` for no warning at all. */
  away: number | null;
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
  /** The map is there. */
  | { type: "shown" }
  | ({ type: "start" } & Pick<Outing, "name" | "line" | "away" | "texts">)
  | ({ type: "warn" } & Pick<Outing, "away">)
  | { type: "pause" | "resume" | "finish" }
  /** The outing is safe elsewhere, or not wanted. */
  | { type: "forget"; id: string }
  /** Whether something can be closed by the back button. */
  | { type: "open"; any: boolean }
  | { type: "share"; name: string; format: FileFormat; content: string }
  /** Sends a text with another app. */
  | { type: "send"; text: string };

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

/** Whether a position is surely further from a line than a distance, in meters. */
export const isBeyond = (line: LonLat[], { at, accuracy }: Fix, distance: number) => distanceToLine(rulerAt(at), line, at) - accuracy > distance;

/** How one leaves a route: positions in a row beyond a limit, which doubles at each warning. So one is told again when it gets worse, and not before. */
export interface Straying {
  far: number;
  limit: number;
  warns?: boolean;
}

/** What a new position tells of it. One that may be within the limit changes nothing, and one on the route starts again. */
export function stray(line: LonLat[], fix: Fix, away: number, { far, limit }: Straying = { far: 0, limit: away }): Straying {
  if (distanceToLine(rulerAt(fix.at), line, fix.at) <= away) return { far: 0, limit: away };
  if (!isBeyond(line, fix, limit)) return { far, limit };
  return far + 1 < FAR ? { far: far + 1, limit } : { far: 0, limit: 2 * limit, warns: true };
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
