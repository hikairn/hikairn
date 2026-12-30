import { isSame, join, type LonLat } from "@hikairn/engine";
import { rating } from "./data/rating.ts";
import { describe, openSaved } from "./data/saved.ts";
import { limitsOf } from "./limits.ts";
import { during } from "./loading.ts";
import type { State } from "./store.ts";

/** Makes a route from stop to stop, as a part of the store. */
export function createPlanning(set: (change: Partial<State>) => void, get: () => State) {
  /** Works out the route through some stops, from what is known of its other legs. */
  const plan = async (stops: LonLat[]) => {
    // A stop on top of the next one leads nowhere.
    stops = stops.filter((stop, i) => !i || !isSame(stop, stops[i - 1]));
    const { selection, range } = get();
    const route = selection?.id === undefined ? selection : null;
    set({ stops, notice: null, cursor: null, selection: stops.length > 1 ? route ?? {} : null, legs: [] });
    if (stops.length < 2) return;
    const { grade, exposure } = limitsOf(range);
    const change: Partial<State> = {};
    try {
      const results = await during(Promise.all(stops.slice(1).map((to, i) => rating.findLeg(...stops[i], ...to, grade, exposure))));
      const found = results.filter((result) => result.status !== "unreachable");
      if (found.length < results.length) Object.assign(change, { notice: "unreachable", selection: null });
      else {
        const blocked = found.filter((result) => result.status === "blocked").map(({ needs }) => needs);
        const needs = blocked.length ? { grade: Math.max(...blocked.map((needs) => needs.grade)), exposure: Math.max(...blocked.map((needs) => needs.exposure)) } : undefined;
        const legs = found.map(({ track }) => track);
        change.legs = legs;
        change.selection = { name: route?.name, saved: route?.saved, track: join(legs), needs };
      }
    } catch {
      Object.assign(change, { notice: "trailsFailed", selection: null });
    }
    // The stops may have changed again since.
    if (get().stops !== stops) return;
    set(change);
    const { saved: id, track } = change.selection ?? {};
    if (id && track) await (await openSaved()).update(id, describe(track, stops));
  };

  const change = (stops: LonLat[]) => {
    set({ past: [...get().past, get().stops] });
    return plan(stops);
  };

  /** The point of a trail for a touched place. */
  const snap = async (point: LonLat) => {
    if (get().stops.some((stop) => isSame(stop, point))) return point;
    set({ notice: null });
    try {
      const found = await during(rating.wayNear(point));
      set({ notice: found ? null : "noTrailNear" });
      return found;
    } catch {
      set({ notice: "trailsFailed" });
    }
  };

  const actions = {
    addStop: async (point, leg) => {
      const stop = await snap(point);
      const { stops } = get();
      if (stop) await change(stops.toSpliced(leg === undefined ? stops.length : leg + 1, 0, stop));
    },

    moveStop: async (stop, point) => {
      const moved = await snap(point);
      if (moved) await change(get().stops.map((other) => (isSame(other, stop) ? moved : other)));
    },

    removeStop: (stop) => void change(get().stops.filter((other) => !isSame(other, stop))),

    goBack: (sameWay) => {
      const { stops } = get();
      change([...stops, ...(sameWay ? stops.slice(0, -1).reverse() : [stops[0]])]);
    },

    undo: () => {
      const { past } = get();
      set({ past: past.slice(0, -1) });
      plan(past.at(-1) ?? []);
    },
  } satisfies Partial<State>;

  return { plan, actions };
}
