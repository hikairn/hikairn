import { type ComponentType, lazy, useEffect } from "react";
import { create } from "zustand";

/** How many things are being loaded or worked out. */
export const useLoading = create(() => 0);
const count = (change: number) => useLoading.setState((loading) => loading + change, true);

/** Counts something among what is loading until it ends, for the bar at the top of the app. */
export async function during<Result>(work: PromiseLike<Result>): Promise<Result> {
  count(1);
  try {
    return await work;
  } finally {
    count(-1);
  }
}

/** Counts among what is loading for as long as it is there, in the place of what comes. */
export function Busy() {
  useEffect(() => {
    count(1);
    return () => count(-1);
  }, []);
  return null;
}

/** What waits for the map to be there, or nothing once it is. */
let waiting: (() => Promise<unknown>)[] | null = [];

/**
 * A part of the app that the first view does without. The map comes first, then all of these behind
 * it. One that is opened before comes at once. Only for parts that bring a library or a lot of
 * data.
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
