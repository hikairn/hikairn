import type { LonLat } from "@rando/engine";
import { getPosition } from "suncalc";
import type { Sun } from "./source.ts";

/** Altitude of the sun in the usual light, in degrees, at the latitudes of most mountains. */
export const USUAL_ALTITUDE = 50;
/** Hours from noon, by the sun, of the usual light. */
const BEFORE_NOON = 2;
/** Furthest that the sun goes from the equator in the usual season, in degrees, and latitude from which it does. */
const SUMMER = 15;
const SEASONS_FROM = 30;

/**
 * Light shown until a time is chosen: ten in the morning, by the sun, in the summer of each hemisphere. Photos of mountains are taken
 * around that time, so the shade that they hold falls on the same side.
 */
export function usualSun(latitude: number): Sun {
  const radians = Math.PI / 180;
  const season = SUMMER * Math.min(1, Math.max(-1, latitude / SEASONS_FROM)) * radians;
  const hour = -BEFORE_NOON * 15 * radians;
  const north = latitude * radians;
  const up = Math.sin(north) * Math.sin(season) + Math.cos(north) * Math.cos(season) * Math.cos(hour);
  const east = -Math.cos(season) * Math.sin(hour);
  const northward = Math.cos(north) * Math.sin(season) - Math.sin(north) * Math.cos(season) * Math.cos(hour);
  return { azimuth: (Math.atan2(east, northward) / radians + 360) % 360, altitude: Math.asin(up) / radians };
}

export const sunAt = (time: number, [lon, lat]: LonLat): Sun => getPosition(new Date(time), lat, lon);

/** Direction of the sun: east, south and up. */
export function directionOf({ azimuth, altitude }: Sun) {
  const [turn, rise] = [azimuth, altitude].map((angle) => (angle * Math.PI) / 180);
  return [Math.sin(turn) * Math.cos(rise), -Math.cos(turn) * Math.cos(rise), Math.sin(rise)];
}
