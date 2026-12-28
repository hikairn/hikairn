import { createReadStream, existsSync, mkdirSync, statSync } from "node:fs";
import { writeFile } from "node:fs/promises";
import { createGunzip } from "node:zlib";
import type { LonLat } from "@rando/engine";
import { parse } from "csv-parse";

/** What was downloaded or drawn, kept between two drawings. */
export const CACHE = new URL("../../../node_modules/.cache/coverage/", import.meta.url);
/** Time after which antennas are downloaded again, in milliseconds. The file may only be asked for twice a day. */
const KEPT = 7 * 24 * 3600 * 1000;
/** Fewer antennas than this mean a broken file, which must not empty the map. */
const FEWEST = 1_000_000;

async function download() {
  const file = new URL("world.csv.gz", CACHE);
  if (existsSync(file) && Date.now() - statSync(file).mtimeMs < KEPT) return file;
  const key = process.env.OPENCELLID_KEY;
  if (!key) throw new Error("OPENCELLID_KEY is missing: it comes with a free account on opencellid.org.");
  const answer = await fetch(`https://opencellid.org/ocid/downloads?token=${key}&type=full&file=cell_towers.csv.gz`);
  // A wrong key, or one used too often, may be answered by a page.
  if (!answer.ok || answer.headers.get("content-type") !== "application/gzip") throw new Error(`OpenCelliD answered ${answer.status} without its file.`);
  mkdirSync(CACHE, { recursive: true });
  await writeFile(file, await answer.bytes());
  return file;
}

/** Antennas of the whole world that phones have heard in the last 18 months: https://opencellid.org, under CC BY-SA 4.0. */
export async function loadAntennas(): Promise<LonLat[]> {
  const places: LonLat[] = [];
  const rows = createReadStream(await download()).pipe(createGunzip()).pipe(parse({ columns: true })) as AsyncIterable<Record<string, string>>;
  for await (const { lon, lat } of rows) places.push([Number(lon), Number(lat)]);
  if (places.length < FEWEST) throw new Error(`Only ${places.length} antennas.`);
  return places;
}
