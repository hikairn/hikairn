import { decode, encode } from "@googlemaps/polyline-codec";
import { type LonLat, rulerAt, summarise, type Track } from "@hikairn/engine";
import Dexie, { type EntityTable } from "dexie";
import simplify from "simplify-js";

/** How far a saved line can be from the real one, in metres. */
const TOLERANCE = 2;

/** A hike kept on this device. Its ratings are worked out again when it is opened, so it only weighs a few kilobytes. */
export interface Saved {
  id: string;
  name: string;
  /** When it was saved, in milliseconds. */
  made: number;
  /** Its line, written by `packLine`. */
  line: string;
  /** Whether it was walked and recorded. Its hours are then the real ones. */
  outing?: boolean;
  /** Points of a route, which can then be changed again. */
  stops: LonLat[];
  summary: { distance: number; ascent: number; descent: number; hours: number; grade: number; estimated: boolean };
}

const database = new Dexie("hikairn") as Dexie & { saved: EntityTable<Saved, "id"> };
database.version(1).stores({ saved: "id, made" });
export const { saved } = database;

/** Leaves out the points that say nothing, then writes the others in a short text. */
export function packLine(points: Track["points"]) {
  const { kx, ky } = rulerAt(points[0]);
  const kept = simplify(points.map(([lon, lat]) => ({ x: lon * kx, y: lat * ky })), TOLERANCE, true);
  return encode(kept.map(({ x, y }) => [y / ky, x / kx]));
}
export const unpackLine = (line: string) => decode(line).map(([lat, lon]): LonLat => [lon, lat]);

/** What is written of a hike. */
export function describe(track: Track, stops: LonLat[]): Pick<Saved, "line" | "stops" | "summary"> {
  const { distance, ascent, descent, hours, grade } = summarise(track);
  return { line: packLine(track.points), stops, summary: { distance, ascent, descent, hours, grade: grade.level, estimated: grade.estimated > 0 } };
}

/** Keeps the hikes that this device does not have, and tells how many. Those that it has stay as they are. */
export async function addMissing(hikes: Saved[]) {
  const known = await saved.bulkGet(hikes.map(({ id }) => id));
  const missing = hikes.filter((_, i) => !known[i]);
  await saved.bulkAdd(missing);
  return missing.length;
}

/** Hikes to do, or walks that were recorded, the last ones first. */
export const listSaved = (walked: boolean) => saved.orderBy("made").reverse().filter(({ outing }) => !!outing === walked).toArray();
