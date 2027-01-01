import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";
import { fillIn, LAST_LATITUDE, toTile } from "@hikairn/engine";
import { download } from "@hikairn/engine/download";
import names from "mcc-mnc-list";
import { GENERATIONS, kindOf, MOST_OPERATORS } from "./networks.ts";
import { ANTENNAS, ANTENNAS_SIZE, ANTENNAS_ZOOM, OPERATORS } from "./tiles.ts";

/**
 * OpenCelliD as it was in February 2021, with every antenna reported since its beginning. Its own
 * site only gives the last 18 months.
 */
const SOURCE = "https://datasets.clickhouse.com/cell_towers.csv.xz";
/** What is sent, along with its rules. */
const PUBLIC = fileURLToPath(new URL("../public", import.meta.url));
/** Fewer antennas than this mean a broken copy, which must not empty the map. */
const FEWEST = 10_000_000;
/** Files across the world. */
const FILES = 2 ** ANTENNAS_ZOOM;

/** Puts numbers in any order. */
function shuffle(values: number[]) {
  for (let i = values.length - 1; i > 0; i--) {
    const other = Math.floor(Math.random() * (i + 1));
    [values[i], values[other]] = [values[other], values[i]];
  }
  return values;
}

/**
 * Names of the networks by their country and their number. A number can have been used twice: the
 * network that still runs comes last.
 */
const brands = new Map(
  names
    .all()
    .sort((a, b) => Number(a.status === "Operational") - Number(b.status === "Operational"))
    .map(({ mcc, mnc, brand, operator }) => [`${mcc}-${Number(mnc)}`, brand || operator]),
);

/**
 * Place of each operator in the list. One that has several networks, or several countries, is there
 * once. A network without a name keeps its number.
 */
const operators = new Map<string, number>();
const operatorOf = (network: string) => {
  const name = brands.get(network) || network;
  if (!operators.has(name)) operators.set(name, operators.size);
  return operators.get(name)!;
};

/** Antennas of each file: the pixel, then what the antenna is, in one number. */
const PIXELS = ANTENNAS_SIZE * ANTENNAS_SIZE;
const files = new Map<number, Set<number>>();
let count = 0;
const source = join(tmpdir(), "antennas.csv.xz");
await download(SOURCE, source);
const unpack = spawn("xz", ["--decompress", "--stdout", source]);
const ended = once(unpack, "close");
for await (const line of createInterface({ input: unpack.stdout })) {
  const [technology, country, network, , , , lon, lat] = line.replaceAll('"', "").split(",", 8);
  const generation = GENERATIONS[technology];
  if (!generation || !(Math.abs(+lat) < LAST_LATITUDE && Math.abs(+lon) < 180)) continue;
  count++;
  const [x, y] = toTile([+lon, +lat], ANTENNAS_ZOOM);
  const [column, row] = [Math.floor(x), Math.floor(y)];
  const key = row * FILES + column;
  let file = files.get(key);
  if (!file) files.set(key, (file = new Set()));
  file.add(
    kindOf(operatorOf(`${country}-${network}`), generation) * PIXELS +
      Math.floor((y - row) * ANTENNAS_SIZE) * ANTENNAS_SIZE +
      Math.floor((x - column) * ANTENNAS_SIZE),
  );
}
if ((await ended)[0]) throw new Error("The copy is damaged.");
if (count < FEWEST) throw new Error(`Only ${count} antennas.`);
if (operators.size > MOST_OPERATORS) throw new Error(`${operators.size} operators do not fit.`);

rmSync(`${PUBLIC}/${ANTENNAS.split("/")[1]}`, { recursive: true, force: true });
let kept = 0;
for (const [key, file] of files) {
  const name = PUBLIC + fillIn(ANTENNAS, { x: key % FILES, y: Math.floor(key / FILES) });
  mkdirSync(dirname(name), { recursive: true });
  // Mixed, the first ones cover most of a town, and the browser skips the others.
  writeFileSync(
    name,
    new Uint16Array(
      shuffle([...file]).flatMap((antenna) => {
        const pixel = antenna % PIXELS;
        return [
          pixel % ANTENNAS_SIZE,
          Math.floor(pixel / ANTENNAS_SIZE),
          Math.floor(antenna / PIXELS),
        ];
      }),
    ),
  );
  kept += file.size;
}
writeFileSync(PUBLIC + OPERATORS, JSON.stringify([...operators.keys()]));
console.log(`${count} antennas, ${kept} in ${files.size} files, ${operators.size} operators`);
