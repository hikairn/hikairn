import { GeolocateControl, type Map as MapLibre, Marker } from "maplibre-gl";
import type { Sent } from "../data/link.ts";
import { watchHeading } from "./heading.ts";
import { hang } from "./maplibre/index.ts";

/** Time to turn the map toward a new heading, in milliseconds. */
const TURN = 200;
/** MapLibre stops following the user when the map moves for any other reason. */
const OURS = { geolocateSource: true };

/**
 * The button that finds the user, and shows where the phone points to. A first touch follows the user, a second one also turns the map with
 * the phone, and a third one stops.
 */
export function addLocate(map: MapLibre, tools: HTMLElement, onFound: (position: Sent | null) => void) {
  const locate = new GeolocateControl({ trackUserLocation: true, positionOptions: { enableHighAccuracy: true, timeout: Infinity } });
  const buttons = hang(map, locate, tools);

  const beam = document.createElement("div");
  beam.className = "heading";
  const marker = new Marker({ element: beam, rotationAlignment: "map", pitchAlignment: "map" });
  let heading: number | null = null;
  let turning = false;
  let stop: (() => void) | undefined;

  const setTurning = (value: boolean) => {
    turning = value;
    buttons.toggleAttribute("data-turning", value);
  };
  const turn = () => {
    if (turning && heading !== null) map.easeTo({ center: marker.getLngLat(), bearing: heading, duration: TURN, easing: (share) => share }, OURS);
  };
  const point = (value: number) => {
    heading = value;
    marker.setRotation(value);
    beam.hidden = false;
    turn();
  };

  locate.on("geolocate", ({ coords, timestamp }) => {
    onFound({ at: [coords.longitude, coords.latitude], time: timestamp });
    marker.setLngLat([coords.longitude, coords.latitude]).addTo(map);
    // Only a touch brings the map closer. What follows keeps the zoom that the user chose.
    locate.options.zoomToUserAccuracy = false;
    turn();
  });
  locate.on("trackuserlocationend", () => setTurning(false));

  const follows = () => locate._watchState === "ACTIVE_LOCK" || locate._watchState === "WAITING_ACTIVE";
  const usual = locate.trigger.bind(locate);
  locate.trigger = () => {
    if (follows() && heading !== null && !turning) {
      setTurning(true);
      turn();
      return true;
    }
    if (turning) map.easeTo({ bearing: 0 }, OURS);
    locate.options.zoomToUserAccuracy = true;
    const done = usual();
    if (follows()) stop ??= watchHeading(point);
    else {
      stop?.();
      stop = undefined;
      heading = null;
      beam.hidden = true;
      marker.remove();
      onFound(null);
    }
    return done;
  };
  beam.hidden = true;
  map.once("remove", () => stop?.());
  return { buttons, follow: () => { if (!follows()) locate.trigger(); } };
}
