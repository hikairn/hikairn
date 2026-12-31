import { clamp } from "@hikairn/engine";
import { measuresOf, type Units } from "../units.ts";
import { strengthAt } from "./fading.ts";

/**
 * From each zoom, the heights between two contour lines, then between two of the stronger ones, in
 * meters or in feet.
 */
export const CONTOURS: Record<Units, Record<number, [every: number, strong: number]>> = {
  metric: { 11: [200, 1000], 12: [100, 500], 13: [50, 250], 14: [20, 100], 15: [10, 50] },
  imperial: { 11: [500, 2500], 12: [250, 1000], 13: [200, 1000], 14: [100, 500], 15: [40, 200] },
};

const zooms = Object.keys(CONTOURS.metric).map(Number);
const [FIRST, LAST] = [Math.min(...zooms), Math.max(...zooms)];
/** Zooms of the relief from which the written heights are worked out. */
export const CONTOUR_RELIEF = { minzoom: FIRST, maxzoom: 13 };
/** Zooms between which the heights are written on the lines. */
export const CONTOUR_HEIGHTS = { minzoom: 14, maxzoom: LAST };

/**
 * Heights between the lines of a view in meters, then how much they show. The first ones come in a
 * zoom ahead, before the trails.
 */
export const contoursAt = (units: Units) => (zoom: number) => {
  const heights = CONTOURS[units][clamp(Math.floor(zoom), FIRST, LAST)];
  const { size } = measuresOf(units).height;
  return [heights[0] * size, heights[1] * size, strengthAt(zoom, FIRST - 1)] as const;
};
