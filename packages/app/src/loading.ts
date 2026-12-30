import { type ComponentType, lazy } from "react";
import { create } from "zustand";

/** How many things are being loaded or worked out. */
export const useLoading = create(() => 0);

/** Counts something among what is loading until it ends, for the bar at the top of the app. */
export async function during<Result>(work: PromiseLike<Result>): Promise<Result> {
  const count = (change: number) => useLoading.setState((loading) => loading + change, true);
  count(1);
  try {
    return await work;
  } finally {
    count(-1);
  }
}

/** What waits for the map to be there, or nothing once it is. */
let waiting: (() => Promise<unknown>)[] | null = [];

/**
 * A part of the app that the first view does without. The map comes first, then all of these behind it. One that is opened before comes at once.
 * It is for what brings a library or a lot of data: a few lines are not worth a file.
 */
export function later<Props extends object>(load: () => Promise<ComponentType<Props>>) {
  if (waiting) waiting.push(load);
  return lazy(async () => ({ default: await during(load()) }));
}

/** To call when the map is there. A part that fails is asked for again when it is opened. */
export function loadRest() {
  for (const load of waiting ?? []) load().catch(() => {});
  waiting = null;
}
