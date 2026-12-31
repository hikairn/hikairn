import Dexie, { type EntityTable } from "dexie";
import type { Saved } from "./saved.ts";

const database = new Dexie("hikairn") as Dexie & { saved: EntityTable<Saved, "id"> };
database.version(1).stores({ saved: "id, made" });
export const { saved } = database;

/**
 * Keeps the hikes that this device does not have, and tells how many. Those that it has stay as
 * they are.
 */
export async function addMissing(hikes: Saved[]) {
  const known = await saved.bulkGet(hikes.map(({ id }) => id));
  const missing = hikes.filter((_, i) => !known[i]);
  await saved.bulkAdd(missing);
  return missing.length;
}

/** Hikes to do, or walks that were recorded, the last ones first. */
export const listSaved = (walked: boolean) =>
  saved
    .orderBy("made")
    .reverse()
    .filter(({ outing }) => !!outing === walked)
    .toArray();
