import type { LonLat } from "@rando/engine";
import CheapRuler from "cheap-ruler";
import type { Map as MapLibre, PointLike } from "maplibre-gl";
import type { Hike } from "../data/hikes.ts";

/** How much further than the centre of the view a place can be and still be looked at. A tilted view goes on up to the horizon. */
const FAR = 2.5;
/** How close to a line the pointer must be, in pixels. */
const CLOSE = 10;

/** The part of the ground that is looked at: its corners, in turn. */
export function areaOf(map: MapLibre): LonLat[] {
  const { clientWidth: width, clientHeight: height } = map.getContainer();
  const pitch = (map.getPitch() * Math.PI) / 180;
  const focal = height / 2 / Math.tan((map.getVerticalFieldOfView() * Math.PI) / 360);
  // How high over the centre of the screen the ground is that far.
  const over = Math.min(Math.acos(Math.cos(pitch) / FAR) - pitch, Math.PI / 3);
  const top = Math.max(height / 2 - focal * Math.tan(over), 0);
  return [[0, top], [width, top], [width, height], [0, height]].map((corner) => map.unproject(corner as PointLike).toArray() as LonLat);
}

/** Whether a place is in an area without hollows. */
function isIn([x, y]: LonLat, area: LonLat[]) {
  const sides = area.map(([fromX, fromY], i) => {
    const [toX, toY] = area[(i + 1) % area.length];
    return (toX - fromX) * (y - fromY) - (toY - fromY) * (x - fromX) > 0;
  });
  return sides.every((side) => side === sides[0]);
}

export const isSeen = ({ lines }: Hike, area: LonLat[]) => lines.some(({ points }) => points.some((point) => isIn(point, area)));

/** Distance from a place to a hike, in metres. */
export function distanceTo({ lines }: Hike, place: LonLat) {
  const ruler = new CheapRuler(place[1], "meters");
  return Math.min(...lines.map(({ points }) => ruler.distance(ruler.pointOnLine(points, place).point, place)));
}

/** Hikes that pass by a point of the screen. */
export function hikesAt(map: MapLibre, hikes: Hike[], { x, y }: { x: number; y: number }): Hike[] {
  const [place, beside] = [[x, y], [x + CLOSE, y]].map((point) => map.unproject(point as PointLike).toArray() as LonLat);
  const ruler = new CheapRuler(place[1], "meters");
  const reach = ruler.distance(place, beside);
  return hikes.filter(({ lines }) => lines.some(({ points, bounds }) =>
    ruler.insideBBox(place, ruler.bufferBBox(bounds, reach)) && ruler.distance(ruler.pointOnLine(points, place).point, place) < reach));
}
