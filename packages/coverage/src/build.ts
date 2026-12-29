import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { toTile } from "@rando/engine";
import { loadAntennas } from "./antennas.ts";
import { ANTENNAS, SIZE, ZOOM } from "./tiles.ts";

/** Where the site finds them. */
const PUBLIC = fileURLToPath(new URL("../../../apps/web/public", import.meta.url));
/** Pixels across a file, and across the world. */
const WITHIN = 2 * SIZE;
const WORLD = 2 ** (ZOOM - 1) * WITHIN;

/** Puts numbers in any order. */
function mix(values: number[]) {
  for (let i = values.length - 1; i > 0; i--) {
    const other = Math.floor(Math.random() * (i + 1));
    [values[i], values[other]] = [values[other], values[i]];
  }
  return values;
}

// Those on the same pixel count once. Mixed, the first ones cover most of a town, and the browser skips the others.
const places = mix([...new Set((await loadAntennas()).map((antenna) => {
  const [column, row] = toTile(antenna, ZOOM - 1).map((value) => Math.floor(value * WITHIN));
  return row * WORLD + column;
}))]);
const files = new Map<string, number[]>();
for (const place of places) {
  const [column, row] = [place % WORLD, Math.floor(place / WORLD)];
  const name = PUBLIC + ANTENNAS.replace("{x}", `${Math.floor(column / WITHIN)}`).replace("{y}", `${Math.floor(row / WITHIN)}`);
  const file = files.get(name);
  if (file) file.push(column % WITHIN, row % WITHIN);
  else files.set(name, [column % WITHIN, row % WITHIN]);
}
rmSync(`${PUBLIC}/${ANTENNAS.split("/")[1]}`, { recursive: true, force: true });
for (const [name, values] of files) {
  mkdirSync(dirname(name), { recursive: true });
  writeFileSync(name, new Uint16Array(values));
}
console.log(`${places.length} antennas in ${files.size} files`);
