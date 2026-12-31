import { decode } from "@googlemaps/polyline-codec";
import Dexie, { type EntityTable } from "dexie";
import type { Saved } from "./saved.ts";
import { pack } from "./trace.ts";

/** A hike that was removed here, until the account knows. */
interface Gone {
  id: string;
  changed: number;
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
      hike.trace = pack([decode(hike.line).map(([lat, lon]) => ({ lat, lon }))]);
      delete hike.line;
    }),
);
database.version(3).stores({ gone: "id" });
export const { saved, gone } = database;

// Each change tells when it was made, for the last one to win on all the devices.
saved.hook("creating", (_, hike) => {
  hike.changed ??= Date.now();
});
saved.hook("updating", (change) =>
  // Opening a hike writes its ratings again, most often the same.
  "sent" in change || !Object.keys(change).length
    ? undefined
    : { changed: Date.now(), sent: false },
);

/** Removes a hike, here and then from the account. */
export const remove = (id: string) =>
  database.transaction("rw", saved, gone, async () => {
    await saved.delete(id);
    await gone.put({ id, changed: Date.now() });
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
