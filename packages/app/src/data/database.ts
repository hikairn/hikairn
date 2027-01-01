import Dexie, { type EntityTable } from "dexie";
import type { Saved } from "./saved.ts";
import { traceOfLine } from "./line.ts";

/** A hike that was removed here, until the account that has it knows. */
interface Gone {
  id: string;
  changed: number;
  owner: string;
}

const database = new Dexie("hikairn") as Dexie & {
  saved: EntityTable<Saved, "id">;
  gone: EntityTable<Gone, "id">;
};
database.version(1).stores({ saved: "id, made" });
// Hikes were a line of text without times.
database.version(2).upgrade((change) =>
  change
    .table("saved")
    .toCollection()
    .modify((hike) => {
      hike.trace = traceOfLine(hike.line);
      delete hike.line;
    }),
);
database.version(3).stores({ gone: "id" });
export const { saved, gone } = database;

// Each change tells when it was made, for the last one to win on all the devices.
saved.hook("creating", (_, hike) => {
  hike.changed ??= Date.now();
});
/**
 * When something changes now. It is after its last change, even if the clock of this device is
 * late.
 */
export const after = (changed = 0) => Math.max(Date.now(), changed + 1);
saved.hook("updating", (change, _, hike) => {
  // What comes from the account or tells about it is no change of the user. Opening a hike writes
  // its ratings again, most often the same.
  const isUsers = !["changed", "sent", "owner"].some((name) => name in change);
  if (isUsers && Object.keys(change).length) return { changed: after(hike.changed), sent: false };
});

/** Removes a hike, here and then from the account that has it. */
export const remove = (id: string) =>
  database.transaction("rw", saved, gone, async () => {
    const { owner, changed } = (await saved.get(id)) ?? {};
    await saved.delete(id);
    if (owner) await gone.put({ id, changed: after(changed), owner });
  });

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
