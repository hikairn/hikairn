import timeZoneAt from "@photostructure/tz-lookup";
import type { Bounds, LonLat } from "@rando/engine";
import { getPosition, getTimes } from "suncalc";

const MINUTE = 60_000;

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

/** Position of the sun in degrees, the azimuth being clockwise from north. */
export interface Sun {
  azimuth: number;
  altitude: number;
}

export const centreOf = ([west, south, east, north]: Bounds): LonLat => [(((west + east) / 2 + 540) % 360) - 180, (south + north) / 2];

export const sunAt = (time: number, [lon, lat]: LonLat): Sun => getPosition(new Date(time), lat, lon);

/** Minutes ahead of universal time, summer time included. */
function offsetAt(zone: string, time: number) {
  const parts = new Intl.DateTimeFormat("en", { timeZone: zone, timeZoneName: "longOffset" }).formatToParts(time);
  const [, sign, hours, minutes] = /([+-])(\d+):(\d+)/.exec(parts.find(({ type }) => type === "timeZoneName")!.value) ?? [, "+", "0", "0"];
  return (sign === "-" ? -1 : 1) * (+hours! * 60 + +minutes!);
}

/** Date and time on the clocks of a place, with its sunrise and sunset as minutes of that day. */
export function clockAt(time: number, [lon, lat]: LonLat) {
  const zone = timeZoneAt(lat, lon);
  const offset = offsetAt(zone, time);
  const local = new Date(time + offset * MINUTE);
  const minutesOf = (date: Date | null) => date && new Date(+date + offset * MINUTE).getUTCHours() * 60 + new Date(+date + offset * MINUTE).getUTCMinutes();
  const { sunrise, sunset } = getTimes(new Date(time), lat, lon, 0, offset);
  return {
    day: local.toISOString().slice(0, 10),
    minutes: local.getUTCHours() * 60 + local.getUTCMinutes(),
    sunrise: minutesOf(sunrise),
    sunset: minutesOf(sunset),
    /** Turns a day and minutes read on those clocks into a time. */
    toTime(day: string, minutes: number) {
      const guess = Date.parse(`${day}T00:00:00Z`) + minutes * MINUTE;
      return guess - offsetAt(zone, guess - offset * MINUTE) * MINUTE;
    },
  };
}
