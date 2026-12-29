import { fromTile, TILE_SIZE, toTile, worldMetres } from "@rando/engine";
import type { CameraUpdateTransformFunction, Map as MapLibre } from "maplibre-gl";

interface Gestures {
  _terrainGesture: { inFlight: boolean };
  _terrainGestureElevation: (...args: unknown[]) => number | undefined;
}

/**
 * MapLibre pulls the point that was grabbed. On a far ridge, a short drag then flies over whole valleys, from its first frame.
 * Without that point, and once the height of the view is held, the ground follows the hand.
 */
export function dragEvenly(map: MapLibre) {
  const gestures = map["_handlerManager"] as unknown as Gestures;
  const grab = gestures._terrainGestureElevation.bind(gestures);
  gestures._terrainGestureElevation = (...args) => {
    const { drag, zoom } = args[4] as { drag?: object; zoom?: object };
    if (zoom || !drag) return grab(...args);
    if (!gestures._terrainGesture.inFlight) {
      gestures._terrainGesture.inFlight = true;
      map["_camera"].holdElevation("gesture");
    }
  };
}

/** Least height of the camera over the ground, compared to its distance to the centre of the view. */
const CLEARANCE = 0.12;

type Pose = Pick<Parameters<CameraUpdateTransformFunction>[0], "center" | "zoom" | "bearing" | "pitch" | "elevation">;

/** Distance from the camera to the centre of the view, the world being 1 wide. */
const reachOf = (map: MapLibre, zoom: number) =>
  map.getContainer().clientHeight / 2 / Math.tan((map.getVerticalFieldOfView() * Math.PI) / 360) / (TILE_SIZE * 2 ** zoom);

/** Metres by which a camera is too low over the ground, below 0 when it is high enough or when that ground is not known yet. */
function missingAt(map: MapLibre, { center, zoom, bearing, pitch, elevation }: Pose) {
  const away = reachOf(map, zoom);
  const [turn, tilt] = [bearing, pitch].map((angle) => (angle * Math.PI) / 180);
  const back = away * Math.sin(tilt);
  const [x, y] = toTile([center.lng, center.lat], 0);
  const metres = away * worldMetres(center.lat);
  const under = map.queryTerrainElevation(fromTile([x - back * Math.sin(turn), y + back * Math.cos(turn)], 0)) ?? -Infinity;
  return under + metres * CLEARANCE - (elevation + metres * Math.cos(tilt));
}

/**
 * The ground is solid: where it would come too close, it pushes the camera up, and nothing else changes. MapLibre only does so during
 * gestures. Elsewhere it turns the camera down, and leaves it there. Here, each movement around a place holds the height of the view as
 * a gesture does, and ends where it was drawn, with its centre put back on the ground in view.
 */
export function stayAbove(map: MapLibre) {
  const camera = map["_camera"];
  let pushed = false;
  map.setTransformCameraUpdate((pose) => {
    const missing = missingAt(map, pose);
    pushed = missing > 0;
    return pushed ? { elevation: pose.elevation + missing } : {};
  });
  // Relief that arrives later may rise around a camera at rest, which MapLibre does not check. A move to where it is does.
  map.on("render", () => {
    const { elevation } = camera.renderedState;
    const pose = { center: map.getCenter(), zoom: map.getZoom(), bearing: map.getBearing(), pitch: map.getPitch(), elevation };
    if (!map.isMoving() && missingAt(map, pose) > 1) map.easeTo({ duration: 0 });
  });

  const [hold, release, ease, finish] = [camera.holdElevation, camera.releaseElevation, camera.easeTo, camera["_finishAnimationElevation"]].map((method) => method.bind(camera)) as
    [typeof camera.holdElevation, typeof camera.releaseElevation, typeof camera.easeTo, () => void];
  camera.holdElevation = () => hold("gesture");
  camera.easeTo = (options, data) => ease({ freezeElevation: !options.center, ...options }, data);
  const settle = () => {
    const { elevation } = camera.renderedState;
    hold("gesture");
    camera.applyUpdatedState({ ...camera.getStateForUpdate(), elevation });
    release();
  };
  camera.releaseElevation = () => camera.isHoldingElevation() && settle();
  // A flight ends on the place it was sent to, which is already on the ground.
  camera["_finishAnimationElevation"] = () => (pushed || camera.isHoldingElevation() ? settle() : finish());
}
