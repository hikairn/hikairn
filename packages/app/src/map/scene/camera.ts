import { toTile } from "@rando/engine";
import type { Map as MapLibre } from "maplibre-gl";

/** Width of the world, in pixels. */
export const worldSize = (map: MapLibre) => 512 * 2 ** map.getZoom();

/** Distance from the camera to the centre of the view, in pixels. */
export const reachOf = (map: MapLibre, fov: number) => map.getCanvas().clientHeight / 2 / Math.tan(fov / 2);

/** Centre of the view, the world being 1 wide. */
export function centreGround(map: MapLibre) {
  const { lng, lat } = map.getCenter();
  return toTile([lng, lat], 0);
}

/** Point of the ground under the camera, the world being 1 wide. */
export function cameraGround(map: MapLibre, fov: number): [number, number] {
  const [x, y] = centreGround(map);
  const bearing = (map.getBearing() * Math.PI) / 180;
  const back = (reachOf(map, fov) * Math.sin((map.getPitch() * Math.PI) / 180)) / worldSize(map);
  return [x - back * Math.sin(bearing), y + back * Math.cos(bearing)];
}

const EARTH_CIRCUMFERENCE = 40_075_017;
/** Metres on the ground for the width of the world, at the centre of the view. */
export const worldMetres = (map: MapLibre) => EARTH_CIRCUMFERENCE * Math.cos((map.getCenter().lat * Math.PI) / 180);
