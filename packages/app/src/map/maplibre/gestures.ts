import { fromTile, radians, worldMeters } from "@hikairn/engine";
import {
  type CameraUpdateTransformFunction,
  type EaseToOptions,
  LngLat,
  type LngLatLike,
  type Map as MapLibre,
  type PaddingOptions,
  type Point,
} from "maplibre-gl";
import {
  awaitsRelief,
  cameraGround,
  centerGround,
  reachOf,
  worldSize,
} from "@hikairn/engine/scene";

/** Least height of the camera over the ground, compared to its distance to the center of the view. */
const CLEARANCE = 0.12;
/** Meters by which a camera at rest may be too low. */
const TOLERANCE = 1;

type Pose = Pick<
  Parameters<CameraUpdateTransformFunction>[0],
  "center" | "zoom" | "bearing" | "pitch" | "elevation"
>;

/**
 * Meters by which a camera is too low over the ground, below 0 when it is high enough or when that
 * ground is not known yet.
 */
function missingAt(map: MapLibre, pose: Pose) {
  const { center, zoom, pitch, elevation } = pose;
  const meters = (reachOf(map) / worldSize(zoom)) * worldMeters(center.lat);
  const under = map.queryTerrainElevation(fromTile(cameraGround(map, pose), 0)) ?? -Infinity;
  return under + meters * CLEARANCE - (elevation + meters * Math.cos(radians(pitch)));
}

/** How far a scroll and a pinch on a trackpad zoom, for each pixel. These are the rates of MapLibre. */
const [SCROLL, PINCH] = [1 / 450, 1 / 100];

/**
 * Zooms by the length of a scroll alone. MapLibre guesses what it comes from by its rhythm, and the
 * same one could go four times as far.
 */
export function scrollEvenly(map: MapLibre) {
  // Browsers tell a pinch by this key.
  map
    .getCanvasContainer()
    .addEventListener(
      "wheel",
      ({ ctrlKey }) => map.scrollZoom.setZoomRate(ctrlKey ? PINCH : SCROLL),
      { capture: true, passive: true },
    );
}

/**
 * Leaves out what a finger does when nobody listens to it. For each event, MapLibre looks for the
 * relief under it.
 */
export function hearLess(map: MapLibre) {
  const { mapEvent } = map["_handlerManager"]._handlersById;
  for (const type of ["touchstart", "touchmove", "touchend", "touchcancel"] as const) {
    const usual = mapEvent[type].bind(mapEvent) as (
      event: TouchEvent,
    ) => ReturnType<typeof mapEvent.touchstart>;
    mapEvent[type] = (event: TouchEvent) => (mapEvent.listens(type) ? usual(event) : undefined);
  }
}

/**
 * Moves the camera up where the ground would come too close, and changes nothing else. MapLibre
 * turns the camera down instead, and leaves it there. Here, each movement around a place holds the
 * height of the view, and ends where it was drawn.
 */
export function stayAbove(map: MapLibre) {
  const camera = map["_camera"];
  map.setTransformCameraUpdate((pose) => {
    const missing = missingAt(map, pose);
    return missing > 0 ? { elevation: pose.elevation + missing } : {};
  });
  // Relief that arrives later may rise around a camera at rest, which MapLibre does not check. A
  // move to where it is does. A coarse one can be wrong by hundreds of meters, so the last one
  // counts.
  map.on("render", () => {
    if (map.isMoving()) return;
    const { elevation } = camera.renderedState;
    const pose = {
      center: map.getCenter(),
      zoom: map.getZoom(),
      bearing: map.getBearing(),
      pitch: map.getPitch(),
      elevation,
    };
    if ([centerGround(map), cameraGround(map)].some((place) => awaitsRelief(map, place))) return;
    if (missingAt(map, pose) > TOLERANCE) map.easeTo({ duration: 0, offset: [0, 0] });
  });

  const [release, ease] = [camera.releaseElevation.bind(camera), camera.easeTo.bind(camera)];
  camera.easeTo = (options, data) => ease({ freezeElevation: !options.center, ...options }, data);
  camera.releaseElevation = () => {
    const { elevation } = camera.renderedState;
    if (camera.isHoldingElevation())
      camera.applyUpdatedState({ ...camera.getStateForUpdate(), elevation });
    release();
  };
}

/** Degrees from a meridian to another one, the short way. */
const turnOf = (from: LngLat, to: LngLat) => new LngLat(to.lng - from.lng, 0).wrap().lng;

/**
 * Keeps the ground under the finger in high latitudes. MapLibre turns the Earth by the way that the
 * finger makes around the pole on the screen. Once the pole is close to the horizon, or behind it,
 * that is up to hundreds of times too far.
 */
export function holdGround(map: MapLibre) {
  const [camera, handlers] = [map["_camera"], map["_handlerManager"]];
  type State = Parameters<typeof camera._projectState>[0];
  type Gesture = { state: State; deltas: { panDelta?: Point; around: Point } };
  const usual: (gesture: Gesture) => State = handlers._handleMapControls.bind(handlers);
  handlers._handleMapControls = (gesture: Gesture): State => {
    const moved = usual(gesture);
    const { state, deltas } = gesture;
    const { panDelta, around } = deltas;
    if (!panDelta || !map.terrain) return moved;
    const before = usual({ ...gesture, deltas: { ...deltas, panDelta: undefined } });
    const projected = camera._projectState(state);
    const [from, to]: LngLat[] = [around.sub(panDelta), around].map((point) =>
      handlers._computePreZoomAroundLoc(projected, point),
    );
    const turn = turnOf(to, from);
    // The Earth turns as a whole, so the center goes no further than the ground under the finger.
    const fits = before.center.distanceTo(moved.center) <= from.distanceTo(to);
    if (fits || Math.abs(turn) >= Math.abs(turnOf(before.center, moved.center))) return moved;
    return { ...moved, center: new LngLat(before.center.lng + turn, moved.center.lat).wrap() };
  };
}

/** MapLibre stops following the user when the map moves for any other reason. */
export const OURS = { geolocateSource: true };

/**
 * Makes each movement hold the middle of what is not covered, or bring its center there, unless it
 * tells an offset or a place to turn around. A screen that turns or changes its size holds it too.
 * MapLibre goes by the middle of the whole map.
 */
export function holdMiddle(map: MapLibre, covered: () => Required<PaddingOptions>) {
  const camera = map["_camera"];
  const offsetNow = (): [number, number] => {
    const { top, right, bottom, left } = covered();
    return [(left - right) / 2, (top - bottom) / 2];
  };
  const centerAt = (offset: [number, number]) => {
    const { clientWidth, clientHeight } = map.getContainer();
    const middle: [number, number] = [clientWidth / 2 + offset[0], clientHeight / 2 + offset[1]];
    // `unproject` would give the relief there, which is beside the plane that the camera turns on.
    return camera.cameraForScreenBox(middle, middle, map.getBearing())!.center;
  };
  const held = <Options extends EaseToOptions>(options: Options): Options => {
    if (options.offset || options.around) return options;
    const offset = offsetNow();
    if (options.center) return { ...options, offset };
    return { freezeElevation: true, ...options, center: centerAt(offset), offset };
  };
  const [ease, fly] = [camera.easeTo.bind(camera), camera.flyTo.bind(camera)];
  camera.easeTo = (options, data) => ease(held(options), data);
  camera.flyTo = (options, data) => fly(held(options), data);
  let center: LngLatLike | undefined;
  map.on("moveend", () => {
    center = centerAt(offsetNow());
  });
  map.on("resize", () => {
    if (center && !map.isMoving()) map.easeTo({ center, duration: 0 }, OURS);
  });
}
