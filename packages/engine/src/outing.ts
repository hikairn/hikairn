import CheapRuler from "cheap-ruler";
import type { LonLat } from "./track.ts";

/** Positions less exact than this say nothing useful, in metres. */
const VAGUE = 50;
/** Shortest move that is kept, in metres. Someone who stands still seems to wander around. */
const STEP = 5;
/** How far from the route one can be before it matters, in metres. */
const AWAY = 40;
/** Positions in a row that must be too far before a warning, as a single one can be wrong. */
export const FAR = 3;

/** Where the phone was. The accuracy is in metres, and the time in milliseconds. */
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

/** What the site asks from the app that shows it. */
export type ToPhone =
  | { type: "hello" }
  | ({ type: "start" } & Pick<Outing, "name" | "line" | "texts">)
  | { type: "pause" | "resume" | "finish" }
  /** The outing is safe elsewhere. */
  | { type: "forget"; id: string }
  | { type: "share"; name: string; content: string };

/** What the app answers. */
export type FromPhone =
  | { type: "outing"; outing: Outing | null }
  | { type: "fix"; fix: Fix }
  | { type: "refused" };

/** Whether a position adds something to the walk. */
export function isStep(last: Fix | undefined, { at, accuracy }: Fix) {
  if (accuracy > VAGUE) return false;
  return !last || new CheapRuler(at[1], "meters").distance(last.at, at) >= Math.max(STEP, accuracy / 2);
}

/** Counts the positions in a row that are surely off the route. Those that may be on it change nothing, and those that are on it start again. */
export function countFar(line: LonLat[], { at, accuracy }: Fix, far: number) {
  const ruler = new CheapRuler(at[1], "meters");
  const distance = ruler.distance(ruler.pointOnLine(line, at).point, at);
  if (distance <= AWAY) return 0;
  return distance - accuracy > AWAY ? far + 1 : far;
}

/** Walked length in metres and time in seconds, without the pauses. */
export function progressOf(parts: Fix[][]) {
  let [distance, seconds] = [0, 0];
  for (const part of parts) {
    if (part.length < 2) continue;
    distance += new CheapRuler(part[0].at[1], "meters").lineDistance(part.map(({ at }) => at));
    seconds += (part.at(-1)!.time - part[0].time) / 1000;
  }
  return { distance, seconds };
}
