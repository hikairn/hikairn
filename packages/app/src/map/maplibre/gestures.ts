import { fromTile, radians, toTile, worldMeters } from "@hikairn/engine";
import type { CameraUpdateTransformFunction, Map as MapLibre } from "maplibre-gl";
import { awaitsRelief, groundUnder, reachOf, worldSize } from "@hikairn/engine/scene";

/** Least height of the camera over the ground, compared to its distance to the center of the view. */
const CLEARANCE = 0.12;
/** Meters by which a camera at rest may be too low. */
const TOLERANCE = 1;

type Pose = Pick<Parameters<CameraUpdateTransformFunction>[0], "center" | "zoom" | "bearing" | "pitch" | "elevation">;

/** The ground under a camera, where the world is 1 wide. */
const groundOf = (map: MapLibre, { center, zoom, bearing, pitch }: Pose) =>
  groundUnder({ center: toTile([center.lng, center.lat], 0), away: reachOf(map) / worldSize(zoom), bearing, pitch });

/** Meters by which a camera is too low over the ground, below 0 when it is high enough or when that ground is not known yet. */
function missingAt(map: MapLibre, pose: Pose) {
  const { center, zoom, pitch, elevation } = pose;
  const meters = (reachOf(map) / worldSize(zoom)) * worldMeters(center.lat);
  const under = map.queryTerrainElevation(fromTile(groundOf(map, pose), 0)) ?? -Infinity;
  return under + meters * CLEARANCE - (elevation + meters * Math.cos(radians(pitch)));
}

/** How far a scroll and a pinch on a trackpad zoom, for each pixel. These are the rates of MapLibre. */
const [SCROLL, PINCH] = [1 / 450, 1 / 100];

/** Zooms by the length of a scroll alone. MapLibre guesses what it comes from by its rhythm, and the same one could go four times as far. */
export function scrollEvenly(map: MapLibre) {
  // Browsers tell a pinch by this key.
  map.getCanvasContainer().addEventListener("wheel", ({ ctrlKey }) => map.scrollZoom.setZoomRate(ctrlKey ? PINCH : SCROLL), { capture: true, passive: true });
}

/** Leaves out what a finger does when nobody listens to it. For each event, MapLibre looks for the relief under it. */
export function hearLess(map: MapLibre) {
  const { mapEvent } = map["_handlerManager"]._handlersById;
  for (const type of ["touchstart", "touchmove", "touchend", "touchcancel"] as const) {
    const usual = mapEvent[type].bind(mapEvent) as (event: TouchEvent) => ReturnType<typeof mapEvent.touchstart>;
    mapEvent[type] = (event: TouchEvent) => (mapEvent.listens(type) ? usual(event) : undefined);
  }
}

/**
 * The ground is solid: where it would come too close, it pushes the camera up, and nothing else changes. MapLibre turns the camera down
 * instead, and leaves it there. Here, each movement around a place holds the height of the view, and ends where it was drawn.
 */
export function stayAbove(map: MapLibre) {
  const camera = map["_camera"];
  map.setTransformCameraUpdate((pose) => {
    const missing = missingAt(map, pose);
    return missing > 0 ? { elevation: pose.elevation + missing } : {};
  });
  // Relief that arrives later may rise around a camera at rest, which MapLibre does not check. A move to where it is does. A coarse one can be
  // wrong by hundreds of meters, so the last one counts.
  map.on("render", () => {
    if (map.isMoving()) return;
    const { elevation } = camera.renderedState;
    const pose = { center: map.getCenter(), zoom: map.getZoom(), bearing: map.getBearing(), pitch: map.getPitch(), elevation };
    if ([toTile([pose.center.lng, pose.center.lat], 0), groundOf(map, pose)].some((place) => awaitsRelief(map, place))) return;
    if (missingAt(map, pose) > TOLERANCE) map.easeTo({ duration: 0 });
  });

  const [release, ease] = [camera.releaseElevation.bind(camera), camera.easeTo.bind(camera)];
  camera.easeTo = (options, data) => ease({ freezeElevation: !options.center, ...options }, data);
  camera.releaseElevation = () => {
    const { elevation } = camera.renderedState;
    if (camera.isHoldingElevation()) camera.applyUpdatedState({ ...camera.getStateForUpdate(), elevation });
    release();
  };
}
