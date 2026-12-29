import { radians, TILE_SIZE, toTile } from "@hikairn/engine";
import type { Map as MapLibre } from "maplibre-gl";

/** Width of the world, in pixels. */
export const worldSize = (zoom: number) => TILE_SIZE * 2 ** zoom;

/** Distance from the camera to the centre of the view, in pixels, for the angle that the view has from its top to its bottom, in radians. */
export const reachOf = (map: MapLibre, fov = radians(map.getVerticalFieldOfView())) => map.getCanvas().height / map.getPixelRatio() / 2 / Math.tan(fov / 2);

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
  const turn = radians(bearing);
  const back = away * Math.sin(radians(pitch));
  return [x - back * Math.sin(turn), y + back * Math.cos(turn)];
}

/** Point of the ground under the camera, the world being 1 wide. */
export const cameraGround = (map: MapLibre, fov: number) =>
  groundUnder({ centre: centreGround(map), away: reachOf(map, fov) / worldSize(map.getZoom()), bearing: map.getBearing(), pitch: map.getPitch() });
