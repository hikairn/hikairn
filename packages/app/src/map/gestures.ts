import { fromTile, toTile } from "@rando/engine";
import type { Map as MapLibre } from "maplibre-gl";
import { worldMetres } from "@rando/engine";
import { groundUnder, reachOf, worldSize } from "@rando/scene";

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

/**
 * The ground is solid: where it would come too close, it pushes the camera up, and nothing else changes. MapLibre only does so during
 * gestures. Elsewhere it turns the camera down, and leaves it there. Here, each movement around a place holds the height of the view as
 * a gesture does, and ends where it was drawn, with its centre put back on the ground in view.
 */
export function stayAbove(map: MapLibre) {
  const camera = map["_camera"];
  let pushed = false;
  map.setTransformCameraUpdate(({ center, zoom, bearing, pitch, elevation }) => {
    const away = reachOf(map, (map.getVerticalFieldOfView() * Math.PI) / 180) / worldSize(zoom);
    const metres = away * worldMetres(center.lat);
    const under = map.queryTerrainElevation(fromTile(groundUnder({ centre: toTile([center.lng, center.lat], 0), away, bearing, pitch }), 0)) ?? 0;
    const missing = under + metres * CLEARANCE - (elevation + metres * Math.cos((pitch * Math.PI) / 180));
    pushed = missing > 0;
    return pushed ? { elevation: elevation + missing } : {};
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
