import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { toTile } from "@rando/engine";
import { loadAntennas } from "./antennas.ts";
import { ANTENNAS, FIRST, LAST, SIZE } from "./tiles.ts";

/** Where the site finds them. */
const PUBLIC = fileURLToPath(new URL("../../../apps/web/public", import.meta.url));
/** Pixels across a file, and across the world at the last zoom. */
const WITHIN = 2 * SIZE;
const WORLD = 2 ** (LAST - 1) * WITHIN;

/** Puts numbers in any order. */
function mix(values: number[]) {
  for (let i = values.length - 1; i > 0; i--) {
    const other = Math.floor(Math.random() * (i + 1));
    [values[i], values[other]] = [values[other], values[i]];
  }
  return values;
}

// Those on the same pixel count once. Mixed, the first ones cover most of a town, and the browser skips the others.
let places = mix([...new Set((await loadAntennas()).map((antenna) => {
  const [column, row] = toTile(antenna, LAST - 1).map((value) => Math.floor(value * WITHIN));
  return row * WORLD + column;
}))]);
rmSync(`${PUBLIC}/${ANTENNAS.split("/")[1]}`, { recursive: true, force: true });
for (let zoom = LAST - 1; zoom >= FIRST - 1; zoom--) {
  const files = new Map<string, number[]>();
  for (const place of places) {
    const [column, row] = [place % WORLD, Math.floor(place / WORLD)];
    const key = ANTENNAS.replace("{z}", `${zoom}`).replace("{x}", `${Math.floor(column / WITHIN)}`).replace("{y}", `${Math.floor(row / WITHIN)}`);
    const file = files.get(key);
    if (file) file.push(column % WITHIN, row % WITHIN);
    else files.set(key, [column % WITHIN, row % WITHIN]);
  }
  for (const [name, values] of files) {
    mkdirSync(PUBLIC + name.slice(0, name.lastIndexOf("/")), { recursive: true });
    writeFileSync(PUBLIC + name, new Uint16Array(values));
  }
  console.log(`zoom ${zoom}: ${places.length} antennas in ${files.size} files`);
  places = [...new Set(places.map((place) => Math.floor(place / WORLD / 2) * WORLD + Math.floor((place % WORLD) / 2)))];
}
