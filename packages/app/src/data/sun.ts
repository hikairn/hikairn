import timeZoneAt from "@photostructure/tz-lookup";
import type { Bounds, LonLat } from "@rando/engine";
import { getPosition, getTimes } from "suncalc";

const MINUTE = 60_000;

/**
 * Light shown until a time is chosen: a summer morning. Low enough to give a shape to slopes, and high enough to agree with the shade
 * that photos hold, as they are taken a little later. Any later, it would come from the bottom of the screen and slopes would look hollow.
 */
export const MORNING: Sun = { azimuth: 100, altitude: 38 };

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
