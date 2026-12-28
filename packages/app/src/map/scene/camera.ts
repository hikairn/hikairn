import { fromTile, toTile } from "@rando/engine";
import type { CameraUpdateTransformFunction, Map as MapLibre } from "maplibre-gl";

/** Width of the world, in pixels. */
export const worldSize = (map: MapLibre) => 512 * 2 ** map.getZoom();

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
function groundUnder({ centre: [x, y], away, bearing, pitch }: Pose): [number, number] {
  const turn = (bearing * Math.PI) / 180;
  const back = away * Math.sin((pitch * Math.PI) / 180);
  return [x - back * Math.sin(turn), y + back * Math.cos(turn)];
}

/** Point of the ground under the camera, the world being 1 wide. */
export const cameraGround = (map: MapLibre, fov: number) =>
  groundUnder({ centre: centreGround(map), away: reachOf(map, fov) / worldSize(map), bearing: map.getBearing(), pitch: map.getPitch() });

const EARTH_CIRCUMFERENCE = 40_075_017;
/** Metres on the ground for the width of the world, at the centre of the view. */
export const worldMetres = (map: MapLibre) => EARTH_CIRCUMFERENCE * Math.cos((map.getCenter().lat * Math.PI) / 180);

/** Least height of the camera over the ground, compared to its distance to the centre of the view. */
const CLEARANCE = 0.12;

/** Looks further down when a slope would come in front of the camera, just enough to stay above it. The angle asked for comes back after it. */
export const stayAbove = (map: MapLibre): CameraUpdateTransformFunction => ({ center, zoom, bearing, pitch, elevation }) => {
  const centre = toTile([center.lng, center.lat], 0);
  const away = reachOf(map, (map.getVerticalFieldOfView() * Math.PI) / 180) / (512 * 2 ** zoom);
  const metres = away * EARTH_CIRCUMFERENCE * Math.cos((center.lat * Math.PI) / 180);
  const clear = (angle: number) => {
    const under = map.queryTerrainElevation(fromTile(groundUnder({ centre, away, bearing, pitch: angle }), 0)) ?? 0;
    return elevation + metres * Math.cos((angle * Math.PI) / 180) > under + metres * CLEARANCE;
  };
  if (clear(pitch)) return {};
  let [low, high] = [0, pitch];
  for (let i = 0; i < 8; i++) {
    const middle = (low + high) / 2;
    if (clear(middle)) low = middle;
    else high = middle;
  }
  return { pitch: low };
};
