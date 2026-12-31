import { radians, TILE_SIZE, toTile } from "@hikairn/engine";
import type { Map as MapLibre } from "maplibre-gl";

/** Width of the world, in pixels. */
export const worldSize = (zoom: number) => TILE_SIZE * 2 ** zoom;

/** Distance from the camera to the center of the view, in pixels. */
export const reachOf = (map: MapLibre) =>
  map.getCanvas().height /
  map.getPixelRatio() /
  2 /
  Math.tan(radians(map.getVerticalFieldOfView()) / 2);

/** Center of the view, the world being 1 wide. */
export function centerGround(map: MapLibre) {
  const { lng, lat } = map.getCenter();
  return toTile([lng, lat], 0);
}

const poseOf = (map: MapLibre) => ({
  center: map.getCenter(),
  zoom: map.getZoom(),
  bearing: map.getBearing(),
  pitch: map.getPitch(),
});

/** Point of the ground under the camera, as it is or in another pose, the world being 1 wide. */
export function cameraGround(
  map: MapLibre,
  { center: { lng, lat }, zoom, bearing, pitch }: ReturnType<typeof poseOf> = poseOf(map),
): [number, number] {
  const [x, y] = toTile([lng, lat], 0);
  const turn = radians(bearing);
  const back = (reachOf(map) / worldSize(zoom)) * Math.sin(radians(pitch));
  return [x - back * Math.sin(turn), y + back * Math.cos(turn)];
}
