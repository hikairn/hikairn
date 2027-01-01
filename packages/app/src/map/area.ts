import { distanceToLine, type LonLat, radians, rulerAt } from "@hikairn/engine";
import { reachOf } from "@hikairn/engine/scene";
import type { Map as MapLibre, PaddingOptions, PointLike } from "maplibre-gl";
import type { Hike } from "../data/hikes.ts";
import { LOOKED_AT } from "./fading.ts";

/** Highest that the ground is looked at over the center of the screen. */
const HIGHEST = radians(60);

/** The part of the ground that is looked at, out of what is covered: its corners, in turn. */
export function areaOf(map: MapLibre, covered: Required<PaddingOptions>): LonLat[] {
  const { clientWidth: width, clientHeight: height } = map.getContainer();
  const pitch = radians(map.getPitch());
  // How high over the center of the screen the ground is that far.
  const over = Math.min(Math.acos(Math.cos(pitch) / LOOKED_AT) - pitch, HIGHEST);
  const top = Math.max(height / 2 - reachOf(map) * Math.tan(over), covered.top);
  const [left, right, bottom] = [covered.left, width - covered.right, height - covered.bottom];
  return [
    [left, top],
    [right, top],
    [right, bottom],
    [left, bottom],
  ].map((corner) => map.unproject(corner as PointLike).toArray() as LonLat);
}

/** Whether a place is in an area without hollows. */
function isIn([x, y]: LonLat, area: LonLat[]) {
  const sides = area.map(([fromX, fromY], i) => {
    const [toX, toY] = area[(i + 1) % area.length];
    return (toX - fromX) * (y - fromY) - (toY - fromY) * (x - fromX) > 0;
  });
  return sides.every((side) => side === sides[0]);
}

export const isSeen = ({ lines }: Hike, area: LonLat[]) =>
  lines.some(({ points }) => points.some((point) => isIn(point, area)));

/** Distance from a place to a hike, in meters. */
export function distanceTo({ lines }: Hike, place: LonLat) {
  const ruler = rulerAt(place);
  return Math.min(...lines.map(({ points }) => distanceToLine(ruler, points, place)));
}
