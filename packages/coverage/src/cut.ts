import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";
import { toTile } from "@rando/engine";
import { ANTENNAS, SIZE, ZOOM } from "./tiles.ts";

/** Where the site finds them. */
const PUBLIC = fileURLToPath(new URL("../../../apps/web/public", import.meta.url));
/** Pixels across a file. */
const WITHIN = 2 * SIZE;
/** Latitude up to which there are maps. */
const MAPPED = 85;
/** Fewer antennas than this mean a broken copy, which must not empty the map. */
const FEWEST = 10_000_000;

/** Puts numbers in any order. */
function mix(values: number[]) {
  for (let i = values.length - 1; i > 0; i--) {
    const other = Math.floor(Math.random() * (i + 1));
    [values[i], values[other]] = [values[other], values[i]];
  }
  return values;
}

/** Pixels of each file that hold an antenna. Those on the same pixel count once. */
const files = new Map<string, Set<number>>();
let count = 0;
// The longitude and the latitude of an antenna on each line.
for await (const line of createInterface({ input: process.stdin })) {
  const [lon, lat] = line.split(",").map(Number);
  if (!(Math.abs(lat) < MAPPED && Math.abs(lon) < 180)) continue;
  count++;
  const [x, y] = toTile([lon, lat], ZOOM - 1);
  const [column, row] = [Math.floor(x), Math.floor(y)];
  const name = PUBLIC + ANTENNAS.replace("{x}", `${column}`).replace("{y}", `${row}`);
  let file = files.get(name);
  if (!file) files.set(name, (file = new Set()));
  file.add(Math.floor((y - row) * WITHIN) * WITHIN + Math.floor((x - column) * WITHIN));
}
if (count < FEWEST) throw new Error(`Only ${count} antennas.`);

rmSync(`${PUBLIC}/${ANTENNAS.split("/")[1]}`, { recursive: true, force: true });
let kept = 0;
for (const [name, pixels] of files) {
  mkdirSync(dirname(name), { recursive: true });
  // Mixed, the first ones cover most of a town, and the browser skips the others.
  writeFileSync(name, new Uint16Array(mix([...pixels]).flatMap((pixel) => [pixel % WITHIN, Math.floor(pixel / WITHIN)])));
  kept += pixels.size;
}
console.log(`${count} antennas on ${kept} pixels, in ${files.size} files`);
