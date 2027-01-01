import type { State } from "./store.ts";

/** What can go over a list in the panel, from the top, and where the state holds it. */
const OVER = [
  ["ready", "ready"],
  ["result", "selection"],
] as const;
export type PanelName = (typeof OVER)[number][0] | NonNullable<State["list"]>;

/** The walk under way, if there is one. */
export const walkOf = ({ outing }: Pick<State, "outing">) =>
  outing?.state === "finished" ? null : outing;

/** What the panel shows. A walk under way takes its place. */
export function openOf(
  state: Pick<State, "outing" | "ready" | "selection" | "list">,
): PanelName | null {
  if (walkOf(state)) return null;
  return OVER.find(([, held]) => state[held])?.[0] ?? state.list;
}
