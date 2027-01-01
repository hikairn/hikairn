import { isSame, join, type LonLat } from "@hikairn/engine";
import { rating } from "./data/rating.ts";
import { describe, openSaved } from "./data/saved.ts";
import { limitsOf } from "./limits.ts";
import { during } from "./loading.ts";
import { openOf } from "./open.ts";
import type { Route, State } from "./store.ts";

/** Whether a touch on the map adds a stop: the route is open, and nothing is over it. */
export const isPlanning = (state: State) => openOf(state) === "route";

/**
 * The places that a route goes through, once each, in the order of their numbers. A loop holds its
 * start twice.
 */
export const placesOf = (stops: LonLat[]) =>
  stops.filter((stop, i) => stops.findIndex((other) => isSame(other, stop)) === i);

/** Makes a route from stop to stop, as a part of the store. */
export function createPlanning(set: (change: Partial<State>) => void, get: () => State) {
  /** Works out a route through its stops. What it was goes on showing meanwhile. */
  const plan = async (wanted: Route | null) => {
    // A stop on top of the next one leads nowhere.
    const stops = wanted?.stops.filter((stop, i, all) => !i || !isSame(stop, all[i - 1])) ?? [];
    const whole = stops.length > 1;
    set({
      notice: null,
      cursor: null,
      route:
        wanted && stops.length
          ? { ...wanted, stops, legs: [], ...(!whole && { track: undefined, needs: undefined }) }
          : null,
    });
    if (!whole) return;
    const { grade, exposure } = limitsOf(get().range);
    // The stops may change again meanwhile.
    const results = await get().ask(
      () =>
        during(
          Promise.all(
            stops.slice(1).map((to, i) => rating.findLeg(...stops[i], ...to, grade, exposure)),
          ),
        ),
      () => get().route?.stops === stops,
    );
    if (!results) return;
    const legs = results.map((result) => (result.status === "unreachable" ? null : result.track));
    const linked = legs.filter((leg) => leg !== null);
    if (linked.length < legs.length)
      return set({
        notice: "unreachable",
        route: { ...get().route!, legs, track: undefined, needs: undefined },
      });
    const blocked = results
      .filter((result) => result.status === "blocked")
      .map(({ needs }) => needs);
    const needs = blocked.length
      ? {
          grade: Math.max(...blocked.map((needs) => needs.grade)),
          exposure: Math.max(...blocked.map((needs) => needs.exposure)),
        }
      : undefined;
    const track = join(linked);
    const route = { ...get().route!, legs, track, needs };
    set({ route });
    if (route.saved) await (await openSaved()).update(route.saved, describe(track, stops));
  };

  /** Changes the route, in a way that can be undone. */
  const change = (route: Route | null) => {
    set({ past: [...get().past, get().route] });
    return plan(route);
  };
  const setStops = (stops: LonLat[]) => void change({ ...get().route, stops, legs: [] });

  /** The point of a trail for a touched place. */
  const snap = async (point: LonLat) => {
    const { route } = get();
    if (route?.stops.some((stop) => isSame(stop, point))) return point;
    set({ notice: null });
    // Of no use for a route that was cleared.
    const found = await get().ask(
      () => during(rating.wayNear(point)),
      () => !route || !!get().route,
    );
    if (found === null) set({ notice: "noTrailNear" });
    return found;
  };

  const actions = {
    addStop: async (point, leg) => {
      set({ list: "route", selection: null, preview: null });
      const stop = await snap(point);
      const stops = get().route?.stops ?? [];
      if (stop) setStops(stops.toSpliced(leg === undefined ? stops.length : leg + 1, 0, stop));
    },

    moveStop: async (stop, point) => {
      const moved = await snap(point);
      if (moved) setStops(get().route!.stops.map((other) => (isSame(other, stop) ? moved : other)));
    },

    setStops,

    editRoute: () => {
      const { selection } = get();
      if (!selection?.stops) return;
      const { name, saved, stops, track } = selection;
      set({ list: "route", selection: null });
      change({ name, saved, stops, track, legs: [] });
    },

    clearRoute: () => void change(null),

    undo: () => {
      const { past } = get();
      set({ past: past.slice(0, -1) });
      plan(past.at(-1) ?? null);
    },
  } satisfies Partial<State>;

  return { plan, actions };
}
