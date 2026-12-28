import timeZoneAt from "@photostructure/tz-lookup";
import type { Bounds, LonLat } from "@rando/engine";
import { getPosition, getTimes } from "suncalc";

const MINUTE = 60_000;

/** What the air takes from red, green and blue light coming from right above, at about 2000 m. */
const AIR = {
  /** Molecules, which scatter blue the most and make the sky blue. */
  molecules: [0.049, 0.086, 0.152],
  /** Clean mountain air still holds a little dust and water. */
  haze: [0.069, 0.083, 0.1],
  /** Ozone absorbs yellow and green, hence the blue hour. */
  ozone: [0.01, 0.028, 0.0013],
};
/** Light shown until a time is chosen: a summer morning. It comes from above on the screen, or slopes would look hollow. */
export const MORNING: Sun = { azimuth: 70, altitude: 35 };
/** Part of the light that the slopes around send back into the shade. */
const BOUNCE = 0.28;
/** How much the eye gets used to a weaker light: 1 would hide the evening. */
const ADAPTATION = 0.75;
/** Altitudes of the sun in the table of its light. Below, it is night. */
export const LIGHT_ALTITUDES = [-18, 90] as const;
const LIGHT_STEPS = 256;

const brightness = ([red, green, blue]: number[]) => 0.21 * red + 0.72 * green + 0.07 * blue;

/** Light of the sun on a slope that faces it, and light of the sky, for a sun at some altitude. */
function received(altitude: number) {
  const height = Math.max(0, altitude);
  // Air crossed by the light, 1 being right above (Kasten and Young).
  const air = 1 / (Math.sin((height * Math.PI) / 180) + 0.50572 * (height + 6.07995) ** -1.6364);
  const risen = Math.min(1, Math.max(0, (altitude + 0.8) / 1.1));
  // The sky still gets light a little after sunset.
  const level = Math.sin((2.5 * Math.log1p(Math.exp(altitude / 2.5)) * Math.PI) / 180);
  const each = (light: (i: number) => number) => [0, 1, 2].map(light);
  return {
    sun: each((i) => risen * Math.exp(-air * (AIR.molecules[i] + AIR.haze[i] + AIR.ozone[i]))),
    // Half of what is scattered goes down. From a low sun, it mostly comes from the thin air high above, which stays blue.
    sky: each((i) => 0.5 * level * (1 - Math.exp((-air / (1 + air / 8)) * (AIR.molecules[i] + AIR.haze[i]))) * Math.exp((-air / 2) * AIR.ozone[i])),
  };
}

/** Light of open flat ground. */
const flat = ({ sun, sky }: ReturnType<typeof received>, altitude: number) =>
  sun.map((value, i) => value * Math.max(0, Math.sin((altitude * Math.PI) / 180)) + sky[i]);
const usual = flat(received(MORNING.altitude), MORNING.altitude).map((value) => value * (1 + BOUNCE));

/**
 * Light by altitude of the sun, 1 being open flat ground in the morning. Rows of red, green, blue and nothing:
 * light of the sun on a slope that faces it, then light from everywhere else.
 */
export function lightTable() {
  const [lowest, highest] = LIGHT_ALTITUDES;
  const rows = Array.from({ length: LIGHT_STEPS }, (_, step) => {
    const altitude = lowest + ((step + 0.5) / LIGHT_STEPS) * (highest - lowest);
    const now = received(altitude);
    const ground = flat(now, altitude);
    return [now.sun, now.sky.map((value, i) => value + BOUNCE * ground[i])]
      .map((light) => [...light.map((value, i) => value / usual[i]), 0]);
  });
  return { width: LIGHT_STEPS, data: new Float32Array([0, 1].flatMap((row) => rows.flatMap((lights) => lights[row]))) };
}

/** Light of the sun before it crosses the air. */
export const sunOutside = usual.map((value) => 1 / value);

/** The eye opens as the light fades. */
export const exposureAt = (altitude: number) => (brightness(flat(received(altitude), altitude).map((value) => value * (1 + BOUNCE))) / brightness(usual) + 1e-4) ** -ADAPTATION;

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
