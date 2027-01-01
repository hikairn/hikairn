import { distancesAlong, type LonLat, type Track } from "@hikairn/engine";
import { decode, encode, type Fields, type Row } from "gpx-codec";

/**
 * What is kept of each point: its place in degrees, its height and how far from there one may have
 * been in meters, and its time in milliseconds since 1970. Places keep 5 digits, or about half a
 * meter, which is finer than a GPS, unless some `loss` makes them coarser. What comes later goes at
 * the end, as the traces that are kept already hold their fields in this order.
 */
const fieldsOf = (loss: number) =>
  ({
    lat: { error: 5e-6 * loss, least: -90, most: 90 },
    lon: { error: 5e-6 * loss, least: -180, most: 180 },
    ele: { error: 0.25, least: -1e6, most: 1e6, optional: true },
    time: { error: 500, least: -8.64e15, most: 8.64e15, optional: true },
    accuracy: { error: 0.5, least: 0, most: 1e6, optional: true },
  }) as const satisfies Fields;
const WALK = fieldsOf(1);
export type Point = Row<typeof WALK>;

/** Where a hike goes, written in a few kilobytes: its parts, with what is known of each point. */
export type Trace = Uint8Array<ArrayBuffer>;

/** Fails when a point cannot be right, such as a latitude over 90 degrees. */
export const pack = (parts: Point[][], loss = 1): Trace => encode(parts, fieldsOf(loss));
/** Fails when anything is damaged. */
export const unpack = (trace: Trace) => decode(trace, WALK);

/** Reads the text of a trace. Fails when it is damaged, so that nothing broken is ever kept here. */
export function traceIn(...text: Parameters<typeof Uint8Array.fromBase64>): Trace {
  const trace = Uint8Array.fromBase64(...text);
  unpack(trace);
  return trace;
}

const placeOf = ({ lon, lat }: Point): LonLat => [lon, lat];
export const linesOf = (parts: Point[][]) => parts.map((part) => part.map(placeOf));

/** For a hike that nobody recorded. Its heights are those of the relief, which is read again. */
export const traceOf = ({ points }: Track) => pack([points.map(([lon, lat]) => ({ lat, lon }))]);

/**
 * The points of a hike to give elsewhere: those that were recorded or read in a file, or else those
 * of the map with the heights of the relief.
 */
export function partsOf({ points }: Track, trace?: Trace): Point[][] {
  const parts = trace && unpack(trace);
  return parts?.[0][0].ele === undefined
    ? [points.map(([lon, lat, ele]) => ({ lat, lon, ele }))]
    : parts;
}

/** Hours walked, without the pauses between the parts, or nothing when the times are not known. */
export function hoursOf(parts: Point[][]) {
  const times = parts.map((part) => (part.at(-1)!.time ?? NaN) - (part[0].time ?? NaN));
  const hours = times.reduce((sum, time) => sum + time) / 3_600_000;
  return Number.isNaN(hours) ? undefined : hours;
}

/** A point on the way from one to the next, with what both of them know. */
function between(a: Point, b: Point, share: number): Point {
  const mix = (from: number, to: number) => from + (to - from) * share;
  return {
    lat: mix(a.lat, b.lat),
    lon: mix(a.lon, b.lon),
    ele: a.ele === undefined || b.ele === undefined ? undefined : mix(a.ele, b.ele),
    time: a.time === undefined || b.time === undefined ? undefined : mix(a.time, b.time),
  };
}

/** What is left of a hike between two shares of its length, from 0 to 1. */
export function cut(parts: Point[][], from: number, to: number): Point[][] {
  const distances = distancesAlong(linesOf(parts).flat());
  const [start, end] = [from, to].map((share) => share * distances.at(-1)!);
  let first = 0;
  return parts
    .map((part) => {
      const along = distances.slice(first, (first += part.length));
      return part.flatMap((point, i) => {
        const kept = along[i] >= start && along[i] <= end ? [point] : [];
        // The ends are rarely on a point.
        for (const at of i + 1 < part.length ? [start, end] : [])
          if (at > along[i] && at < along[i + 1])
            kept.push(between(point, part[i + 1], (at - along[i]) / (along[i + 1] - along[i])));
        return kept;
      });
    })
    .filter((part) => part.length > 0);
}
