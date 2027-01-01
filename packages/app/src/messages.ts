import type { Fix, Outing } from "@hikairn/engine";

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
  | { type: "send"; text: string }
  /** Asks for an account at Google, for the app that has this name there. */
  | { type: "google"; client: string };

/** What the app answers. */
export type FromPhone =
  | { type: "outing"; outing: Outing | null }
  | { type: "fix"; fix: Fix }
  | { type: "refused" }
  /** Proof from Google of who the user is, or nothing when they gave up. */
  | { type: "google"; token: string | null }
  /** The back button was pressed while something was open. */
  | { type: "back" };
