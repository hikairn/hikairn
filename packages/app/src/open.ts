import type { State } from "./store.ts";

/** What the panel shows: a walk about to start goes over a hike, which goes over a list. */
export const openOf = ({ ready, selection, list }: Pick<State, "ready" | "selection" | "list">) =>
  ready ? "ready" : selection ? "result" : list;
