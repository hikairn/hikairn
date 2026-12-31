import {
  enum as oneOf,
  type infer as Infer,
  maximum,
  nullable,
  number,
  object,
  optional,
  positive,
  regex,
  string,
} from "zod/mini";
import type { Ask } from "./sync.ts";

const Figure = number().check(positive(), maximum(1000));

/** What the user chooses for themselves on all their devices. The theme is for each device. */
export const Preferences = object({
  /** Two letters. Without one, that of the browser is used. */
  language: optional(string().check(regex(/^[a-z]{2}$/))),
  units: oneOf(["metric", "imperial"]),
  /** In kilograms, and on the flat in km/h. */
  weight: Figure,
  pace: Figure,
  /** How far from a route the phone warns, in meters, or `null` for never. */
  away: nullable(Figure),
});
export type Preferences = Infer<typeof Preferences>;

/** What the server tells of someone. */
export interface Me {
  /** Whether they agreed to send their heart rate. */
  heart: boolean;
  preferences: Preferences | null;
  /** When they last changed them, in milliseconds, or 0 for never. */
  tuned: number;
  /** How others see them. The name is `null` until they choose one. */
  handle: string | null;
  picture: string;
  open: boolean;
  /** How many people ask to be their friend. */
  waiting: number;
}

/**
 * Makes the preferences of this device and of the account the same, the last change winning. Those
 * that were chosen before there was an account only go to one that has none.
 */
export async function syncPreferences(
  ask: Ask,
  preferences: Preferences,
  tuned: number,
  areUsual: boolean,
): Promise<Me> {
  const there = await ask<Me>("GET", "/me");
  if (there.tuned > tuned) return there;
  const changed = tuned || (areUsual ? 0 : Date.now());
  if (changed > there.tuned) await ask("PUT", "/me/preferences", { changed, preferences });
  return { ...there, preferences, tuned: changed };
}
