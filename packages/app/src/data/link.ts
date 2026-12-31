import type { LonLat } from "@hikairn/engine";
import { encode } from "gpx-codec";
import { SITE } from "../site.ts";
import { thin } from "./saved.ts";
import { type Trace, unpack } from "./trace.ts";

/** Digits of a place, to about a meter. */
export const DIGITS = 5;

/**
 * A place that is sent, with the moment when someone was there if it is their own position, in
 * milliseconds.
 */
export interface Sent {
  at: LonLat;
  time?: number;
}

/** Latitude and longitude, as rescue services and other maps read them. */
export const writePlace = ([lon, lat]: LonLat) =>
  [lat, lon].map((value) => value.toFixed(DIGITS)).join(", ");

/**
 * Opens the map at a place. What follows the # stays in the browser, so no server learns where
 * someone is.
 */
export const linkTo = ({ at: [lon, lat], time }: Sent) =>
  `${SITE}/#at=${[lat.toFixed(DIGITS), lon.toFixed(DIGITS), ...(time ? [Math.round(time / 1000)] : [])]}`;

/** The place that such a link holds, if it is one. */
export function readLink(hash: string): Sent | null {
  const [lat, lon, seconds] =
    hash
      .match(/^#at=([-.,\d]+)$/)?.[1]
      .split(",")
      .map(Number) ?? [];
  if (!(Math.abs(lat) <= 90 && Math.abs(lon) <= 180)) return null;
  return { at: [lon, lat], ...(seconds > 0 && { time: seconds * 1000 }) };
}

/** How far the line of a link can be from the real one at first, in meters. */
const CLOSE = 2;
/** Letters that a link can have for its trace, as some apps cut what is longer. */
const LONGEST = 1500;

/**
 * Opens a hike, which the link holds whole: no server keeps it, or learns of it. It has no times,
 * and the longest ones are drawn with fewer points.
 */
export function linkToHike(name: string, lines: Parameters<typeof thin>[0][]) {
  let letters = "";
  for (let tolerance = CLOSE; !letters || letters.length > LONGEST; tolerance *= 1.5) {
    const parts = lines.map((line) => thin(line, tolerance).map(([lon, lat]) => ({ lat, lon })));
    const trace = encode(parts, { place: tolerance / 2 });
    letters = btoa(String.fromCharCode(...trace));
  }
  const safe = letters.replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
  return `${SITE}/#hike=${safe},${encodeURIComponent(name)}`;
}

/**
 * The hike that such a link holds, `null` for any other address, or `damaged` when a part of it was
 * lost.
 */
export function readHikeLink(hash: string): { name: string; trace: Trace } | "damaged" | null {
  const [, letters, name] = hash.match(/^#hike=([^,]*),?(.*)$/) ?? [];
  if (letters === undefined) return null;
  try {
    const text = atob(letters.replaceAll("-", "+").replaceAll("_", "/"));
    const trace = Uint8Array.from(text, (letter) => letter.charCodeAt(0));
    unpack(trace);
    return { name: decodeURIComponent(name), trace };
  } catch {
    return "damaged";
  }
}
