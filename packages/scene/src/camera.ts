import { EARTH_CIRCUMFERENCE, toTile } from "@rando/engine";
import type { Map as MapLibre } from "maplibre-gl";

/** Width of the world, in pixels. */
export const worldSize = (zoom: number) => 512 * 2 ** zoom;

/** Distance from the camera to the centre of the view, in pixels. */
export const reachOf = (map: MapLibre, fov: number) => map.getCanvas().clientHeight / 2 / Math.tan(fov / 2);

/** Centre of the view, the world being 1 wide. */
export function centreGround(map: MapLibre) {
  const { lng, lat } = map.getCenter();
  return toTile([lng, lat], 0);
}

interface Pose {
  /** Centre of the view, the world being 1 wide. */
  centre: readonly [number, number];
  /** Distance to the centre, the world being 1 wide, then angles in degrees. */
  away: number;
  bearing: number;
  pitch: number;
}

/** Point of the ground under a camera, the world being 1 wide. */
export function groundUnder({ centre: [x, y], away, bearing, pitch }: Pose): [number, number] {
  const turn = (bearing * Math.PI) / 180;
  const back = away * Math.sin((pitch * Math.PI) / 180);
  return [x - back * Math.sin(turn), y + back * Math.cos(turn)];
}

/** Point of the ground under the camera, the world being 1 wide. */
export const cameraGround = (map: MapLibre, fov: number) =>
  groundUnder({ centre: centreGround(map), away: reachOf(map, fov) / worldSize(map.getZoom()), bearing: map.getBearing(), pitch: map.getPitch() });

/** Metres on the ground for the width of the world, at a latitude. */
export const worldMetres = (latitude: number) => EARTH_CIRCUMFERENCE * Math.cos((latitude * Math.PI) / 180);
