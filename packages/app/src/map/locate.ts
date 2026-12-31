import type { LonLat } from "@hikairn/engine";
import { GeolocateControl, type Map as MapLibre, Marker } from "maplibre-gl";
import type { Sent } from "../data/link.ts";
import { ALL_SHOWN } from "./fading.ts";
import { watchHeading } from "./heading.ts";
import { hang } from "./maplibre/index.ts";

/** Time to turn the map toward a new heading, in milliseconds. */
const TURN = 200;
/** MapLibre stops following the user when the map moves for any other reason. */
const OURS = { geolocateSource: true };

/** Zoom that shows the hikes around the user, once they have come in. */
const AROUND = ALL_SHOWN;

/**
 * Shows where the user is as long as the map is open, wherever it looks, and the button that goes
 * there. A first touch follows the user, a second one also turns the map with the phone, and a
 * third one stops both. When the map has no place of its own, it starts around the user.
 */
export function addLocate(
  map: MapLibre,
  place: HTMLElement,
  placed: boolean,
  onFound: (position: Sent) => void,
) {
  const locate = new GeolocateControl({
    trackUserLocation: true,
    positionOptions: { enableHighAccuracy: true, timeout: Infinity },
  });
  const beam = document.createElement("div");
  beam.className = "heading";
  beam.hidden = true;
  const marker = new Marker({ element: beam, rotationAlignment: "map", pitchAlignment: "map" });
  let heading: number | null = null;
  let turning = false;
  let stop: (() => void) | undefined;
  let settled = placed;
  map.once("movestart", () => {
    settled = true;
  });

  const setTurning = (value: boolean) => {
    turning = value;
    button.toggleAttribute("data-turning", value);
  };
  const turn = () => {
    if (turning && heading !== null)
      map.easeTo(
        { center: marker.getLngLat(), bearing: heading, duration: TURN, easing: (share) => share },
        OURS,
      );
  };
  const point = (value: number) => {
    heading = value;
    marker.setRotation(value);
    beam.hidden = false;
    turn();
  };

  locate.on("geolocate", ({ coords, timestamp }) => {
    const at: LonLat = [coords.longitude, coords.latitude];
    onFound({ at, time: timestamp });
    marker.setLngLat(at).addTo(map);
    if (!settled) map.jumpTo({ center: at, zoom: AROUND });
    settled = true;
    // Only a touch brings the map closer. What follows keeps the zoom that the user chose.
    locate.options.zoomToUserAccuracy = false;
    turn();
  });
  locate.on("trackuserlocationend", () => setTurning(false));

  const follows = () =>
    locate._watchState === "ACTIVE_LOCK" || locate._watchState === "WAITING_ACTIVE";
  const usual = locate.trigger.bind(locate);
  /**
   * Goes on showing the user, without following them. MapLibre only does so once the map has moved
   * away.
   */
  const rest = () => {
    if (locate._watchState === "OFF") usual();
    locate._watchState = "BACKGROUND";
    const { classList } = locate._geolocateButton;
    classList.remove("maplibregl-ctrl-geolocate-active", "maplibregl-ctrl-geolocate-waiting");
    classList.add("maplibregl-ctrl-geolocate-background");
    setTurning(false);
  };
  locate.trigger = () => {
    if (!follows()) {
      locate.options.zoomToUserAccuracy = true;
      // After an error, MapLibre first turns off.
      while (!follows()) usual();
      stop ??= watchHeading(point);
    } else if (heading !== null && !turning) {
      setTurning(true);
      turn();
    } else {
      if (turning) map.easeTo({ bearing: 0 }, OURS);
      rest();
    }
    return true;
  };
  // The circle that tells how precise the position is reads the relief under it. MapLibre would do
  // so for each picture.
  const measure = locate._onUpdate;
  locate._onUpdate = () => {
    if (!map.isMoving()) measure();
  };
  /**
   * MapLibre first asks the browser whether it can tell the position. Until then, there is nothing
   * to touch nor to measure.
   */
  const setUp = new Promise<void>((resolve) => {
    const finish = locate._finishSetupUI;
    locate._finishSetupUI = (supported) => {
      finish(supported);
      if (!supported || !locate._setup) return;
      map.on("moveend", measure);
      rest();
      resolve();
    };
  });
  const button = hang(map, locate, place);
  map.once("remove", () => stop?.());
  return () =>
    void setUp.then(() => {
      if (!follows()) locate.trigger();
    });
}
