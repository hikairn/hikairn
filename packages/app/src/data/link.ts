import type { LonLat } from "@hikairn/engine";
import { SITE } from "../site.ts";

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
