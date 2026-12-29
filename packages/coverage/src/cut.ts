import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";
import { fromTile, toTile, worldMetres } from "@hikairn/engine";
import { ANTENNAS, SIZE, ZOOM } from "./tiles.ts";

/** Where the site finds them. */
const PUBLIC = fileURLToPath(new URL("../../../apps/web/public", import.meta.url));
/** Pixels across a file. */
const WITHIN = 2 * SIZE;
/** Latitude up to which there are maps. */
const MAPPED = 85;
/** Fewer antennas than this mean a broken copy, which must not empty the map. */
const FEWEST = 10_000_000;
/**
 * OpenCelliD places an antenna at the mean of where phones heard it, which can be a kilometre away from its mast. A mast mostly holds several
 * antennas, so one that stands alone is likely to be misplaced. It only counts when there is another one this close, in metres.
 */
const CONFIRMS = 500;
/** Files across the world. */
const FILES = 2 ** (ZOOM - 1);

/** Puts numbers in any order. */
function mix(values: number[]) {
  for (let i = values.length - 1; i > 0; i--) {
    const other = Math.floor(Math.random() * (i + 1));
    [values[i], values[other]] = [values[other], values[i]];
  }
  return values;
}

/** Pixels of the antennas of each file, one after the other. */
const files = new Map<number, number[]>();
const fileAt = (column: number, row: number) => files.get(row * FILES + ((column + FILES) % FILES)) ?? [];
let count = 0;
// The longitude and the latitude of an antenna on each line.
for await (const line of createInterface({ input: process.stdin })) {
  const [lon, lat] = line.split(",").map(Number);
  if (!(Math.abs(lat) < MAPPED && Math.abs(lon) < 180)) continue;
  count++;
  const [x, y] = toTile([lon, lat], ZOOM - 1);
  const [column, row] = [Math.floor(x), Math.floor(y)];
  const key = row * FILES + column;
  let file = files.get(key);
  if (!file) files.set(key, (file = []));
  file.push(Math.floor((y - row) * WITHIN) * WITHIN + Math.floor((x - column) * WITHIN));
}
if (count < FEWEST) throw new Error(`Only ${count} antennas.`);

rmSync(`${PUBLIC}/${ANTENNAS.split("/")[1]}`, { recursive: true, force: true });
let kept = 0;
for (const key of files.keys()) {
  const [column, row] = [key % FILES, Math.floor(key / FILES)];
  const metres = worldMetres(fromTile([column, row + 0.5], ZOOM - 1)[1]) / FILES / WITHIN;
  const near = Math.ceil(CONFIRMS / metres);
  // Antennas of each pixel of the file, and of those around it.
  const across = WITHIN + 2 * near;
  const counts = new Uint16Array(across * across);
  for (let i = 0; i < 9; i++) {
    const [aside, below] = [(i % 3) - 1, Math.floor(i / 3) - 1];
    for (const pixel of fileAt(column + aside, row + below)) {
      const [px, py] = [(pixel % WITHIN) + aside * WITHIN + near, Math.floor(pixel / WITHIN) + below * WITHIN + near];
      if (px >= 0 && py >= 0 && px < across && py < across) counts[py * across + px]++;
    }
  }
  const confirmed = (pixel: number) => {
    const [px, py] = [(pixel % WITHIN) + near, Math.floor(pixel / WITHIN) + near];
    let found = 0;
    for (let down = -near; down <= near; down++) {
      for (let right = -near; right <= near; right++) if (Math.hypot(down, right) * metres <= CONFIRMS) found += counts[(py + down) * across + px + right];
      if (found > 1) return true;
    }
    return false;
  };
  const pixels = [...new Set(fileAt(column, row))].filter(confirmed);
  if (!pixels.length) continue;
  const name = PUBLIC + ANTENNAS.replace("{x}", `${column}`).replace("{y}", `${row}`);
  mkdirSync(dirname(name), { recursive: true });
  // Mixed, the first ones cover most of a town, and the browser skips the others.
  writeFileSync(name, new Uint16Array(mix(pixels).flatMap((pixel) => [pixel % WITHIN, Math.floor(pixel / WITHIN)])));
  kept += pixels.length;
}
console.log(`${count} antennas, kept on ${kept} pixels`);
