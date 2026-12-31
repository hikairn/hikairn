import { clamp } from "@hikairn/engine";
import type { ExpressionSpecification } from "maplibre-gl";
import { FIRST_ZOOM } from "../zooms.ts";

/**
 * Zooms that anything takes to come in, from its first one, and to leave in the same way, up to its
 * last one.
 */
export const FADING = 1;
/**
 * Distances, the center of the view being at 1: up to where the ground is looked at, as a tilted
 * view goes on up to the horizon, then from where what shows starts to fade before it.
 */
export const LOOKED_AT = 2.5;
const FADE = 1.5;

/** How much shows at a zoom of what is there from one zoom to another, up to 1. */
export const strengthAt = (zoom: number, first = FIRST_ZOOM, last = Infinity) =>
  clamp(Math.min(zoom - first, last - zoom) / FADING);

/** Whether anything shows of what comes in at the first zoom, and where all of it does. */
export const isShown = (zoom: number) => strengthAt(zoom) > 0;
export const ALL_SHOWN = FIRST_ZOOM + FADING;

/**
 * The same, with where it starts to fade and where it is gone, or `null` when nothing shows. The
 * relief gets coarser with the distance, by a zoom each time that it doubles, and this goes no
 * further than where it is fine enough.
 */
export function shownAt(zoom: number, first = FIRST_ZOOM, last?: number) {
  const strength = strengthAt(zoom, first, last);
  if (!strength) return null;
  const near = Math.min(2 ** (zoom - first) / FADE, 1);
  return { strength, reach: [FADE * near, LOOKED_AT * near] as const };
}

/** The same for names and icons that MapLibre places: the zooms of their layer, then their opacity. */
export const placedBetween = (first: number, last?: number) => ({
  zooms: { minzoom: first, ...(last && { maxzoom: last }) },
  opacity: [
    "interpolate",
    ["linear"],
    ["zoom"],
    first,
    0,
    first + FADING,
    1,
    ...(last ? [last - FADING, 1, last, 0] : []),
  ] as ExpressionSpecification,
});
