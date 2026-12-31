import { clamp, degrees, type LonLat, modulo, radians } from "@hikairn/engine";
import { getPosition } from "suncalc";
import type { Sun } from "./source.ts";

/**
 * Altitude of the sun in the usual light, in degrees: that of most mountains in the morning. It is
 * the same everywhere, or the map would darken toward the poles.
 */
export const USUAL_ALTITUDE = 50;
/** Hours from noon, by the sun, of the usual light. */
const BEFORE_NOON = 2;
/**
 * Furthest that the sun goes from the equator in the usual season, in degrees, and latitude from
 * which it does.
 */
const SUMMER = 15;
const SEASONS_FROM = 30;
/** Degrees that the sun turns in an hour. */
const HOUR = 15;

/**
 * Light shown until a time is chosen, from where the sun is at ten in the morning, in the summer of
 * each hemisphere.
 */
export function usualSun(latitude: number): Sun {
  const season = radians(SUMMER * clamp(latitude / SEASONS_FROM, -1));
  const hour = radians(-BEFORE_NOON * HOUR);
  const north = radians(latitude);
  const east = -Math.cos(season) * Math.sin(hour);
  const northward =
    Math.cos(north) * Math.sin(season) - Math.sin(north) * Math.cos(season) * Math.cos(hour);
  return { azimuth: modulo(degrees(Math.atan2(east, northward)), 360), altitude: USUAL_ALTITUDE };
}

export const sunAt = (time: number, [lon, lat]: LonLat): Sun =>
  getPosition(new Date(time), lat, lon);

/** Direction of the sun: east, south and up. */
export function directionOf({ azimuth, altitude }: Sun) {
  const [turn, rise] = [azimuth, altitude].map(radians);
  return [Math.sin(turn) * Math.cos(rise), -Math.cos(turn) * Math.cos(rise), Math.sin(rise)];
}
