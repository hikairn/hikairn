import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";
import { fromTile, squareOf } from "@hikairn/engine";
import { readField } from "./grib.ts";
import { type Day, deepest, depthOf, Model } from "./model.ts";
import { dayNumber, DAYS, FINEST, pack, SAMPLES, SNOW } from "./tiles.ts";

/** Forecast of ECMWF at midnight of each day, universal time. Those of the last four days are there. */
const SOURCE = "https://data.ecmwf.int/forecasts";
/** Where the site finds the files. */
const PUBLIC = fileURLToPath(new URL("../../../apps/web/public", import.meta.url));
/** What turns a height of the model into meters. */
const GRAVITY = 9.80665;
/** Share of land from which the model works out the snow of a cell. */
const LAND = 0.5;
/** Share of the land under snow outside of which the forecast is broken. It goes from about 10 to 50 % with the season. */
const [LEAST, MOST] = [0.03, 0.7];

const work = mkdtempSync(join(tmpdir(), "snow-"));
const curl = (...args: string[]) => execFileSync("curl", ["--fail", "--silent", "--show-error", "--location", "--retry", "5", "--retry-all-errors", ...args], { maxBuffer: 2 ** 26 });

/** A forecast some hours after its start. */
function openStep(date: string, hours: number) {
  const name = `${SOURCE}/${date.replaceAll("-", "")}/00z/ifs/0p1/oper/${date.replaceAll("-", "")}000000-${hours}h-oper-fc-sfc`;
  const fields = curl(`${name}.index`).toString().trim().split("\n").map((line) => JSON.parse(line));
  return (wanted: string) => {
    const { _offset: from, _length: length } = fields.find(({ param }) => param === wanted);
    const [packed, plain] = [join(work, "packed"), join(work, "plain")];
    curl("--range", `${from}-${from + length - 1}`, "--output", packed, `${name}.grib2`);
    execFileSync("grib_set", ["-r", "-s", "packingType=grid_ieee", packed, plain]);
    return readField(readFileSync(plain));
  };
}

/** The last forecast that is whole, of today or of yesterday. */
function openLast() {
  const [today, yesterday] = [0, 1].map((ago) => new Date(Date.now() - ago * 24 * 3600 * 1000).toISOString().slice(0, 10));
  try {
    openStep(today, 24 * DAYS);
    return today;
  } catch {
    return yesterday;
  }
}

const first = openLast();
const start = openStep(first, 0);
const model = new Model(start("z").map((value) => value / GRAVITY), start("lsm").map((share) => Number(share >= LAND)));

const depthAfter = (days: number) => {
  const read = openStep(first, 24 * days);
  return depthOf(read("sd"), read("rsn"));
};
const days: Day[] = [];
let before = depthAfter(0);
for (let day = 1; day <= DAYS; day++) {
  const after = depthAfter(day);
  // In doubt, the most severe: new snow of the day counts, and so does what melts during it.
  days.push(model.snowOf(deepest(before, after)));
  before = after;
}
rmSync(work, { recursive: true });

const share = model.shareUnder(days[0]);
if (!(share > LEAST && share < MOST)) throw new Error(`${Math.round(share * 100)} % of the land under snow.`);

rmSync(`${PUBLIC}/${SNOW.split("/")[1]}`, { recursive: true, force: true });
let [count, size] = [0, 0];
for (let zoom = 0; zoom <= FINEST; zoom++) {
  for (const [x, y] of squareOf(0, 0, 2 ** zoom)) {
    const places = Array.from({ length: SAMPLES }, (_, i) => fromTile([x + i / (SAMPLES - 1), y + i / (SAMPLES - 1)], zoom));
    const file = gzipSync(pack(dayNumber(first), (sample, day) => model.at(days[day], places[sample % SAMPLES][0], places[Math.floor(sample / SAMPLES)][1])), { level: 9 });
    const name = PUBLIC + SNOW.replace("{z}", `${zoom}`).replace("{x}", `${x}`).replace("{y}", `${y}`);
    mkdirSync(dirname(name), { recursive: true });
    writeFileSync(name, file);
    count++;
    size += file.length;
  }
}
console.log(`Snow from ${first}, ${DAYS} days, ${Math.round(share * 100)} % of the land, ${count} files, ${(size / 1e6).toFixed(1)} MB`);
