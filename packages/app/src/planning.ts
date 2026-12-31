import { isSame, join, type LonLat } from "@hikairn/engine";
import { rating } from "./data/rating.ts";
import { describe, openSaved } from "./data/saved.ts";
import { limitsOf } from "./limits.ts";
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
    // The stops may change again meanwhile.
    const results = await get().ask(() => Promise.all(stops.slice(1).map((to, i) => rating.findLeg(...stops[i], ...to, grade, exposure))), () => get().stops === stops);
    if (!results || get().stops !== stops) return;
    const found = results.filter((result) => result.status !== "unreachable");
    if (found.length < results.length) return set({ notice: "unreachable", selection: null });
    const blocked = found.filter((result) => result.status === "blocked").map(({ needs }) => needs);
    const needs = blocked.length ? { grade: Math.max(...blocked.map((needs) => needs.grade)), exposure: Math.max(...blocked.map((needs) => needs.exposure)) } : undefined;
    const legs = found.map(({ track }) => track);
    const track = join(legs);
    set({ legs, selection: { name: route?.name, saved: route?.saved, track, needs } });
    if (route?.saved) await (await openSaved()).update(route.saved, describe(track, stops));
  };

  const change = (stops: LonLat[]) => {
    set({ past: [...get().past, get().stops] });
    return plan(stops);
  };

  /** Place that was touched last. */
  let touched: LonLat | undefined;
  /** The point of a trail for a touched place. Another touch, or another route, takes its place. */
  const snap = async (point: LonLat) => {
    const { stops, selection } = get();
    if (stops.some((stop) => isSame(stop, point))) return point;
    touched = point;
    set({ notice: null });
    const found = await get().ask(() => rating.wayNear(point), () => touched === point && get().stops === stops && get().selection === selection);
    if (found === null) set({ notice: "noTrailNear" });
    return found;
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
