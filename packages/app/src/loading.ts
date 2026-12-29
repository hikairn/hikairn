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
