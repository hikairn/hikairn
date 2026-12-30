import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";
import { fromTile, squareOf } from "@hikairn/engine";
import { readField } from "./grib.ts";
import { aloft, depthOf, Model, mostOf, speedOf, type Step } from "./model.ts";
import { FINEST, FORECAST, hourOf, type LayerName, LAYERS, pack, SAMPLES, stepOf } from "./tiles.ts";

/** Forecasts of ECMWF. Those of the last four days are there. */
const SOURCE = "https://data.ecmwf.int/forecasts";
/** Where the site finds the files. */
const PUBLIC = fileURLToPath(new URL("../../../apps/web/public", import.meta.url));
/** Hours between two forecasts that go far enough: those of midnight and of noon, universal time. */
const EVERY = 12;
/** What turns a height of the model into meters. */
const GRAVITY = 9.80665;
/** Degrees at which water freezes, from the lowest temperature that there is. */
const FREEZING = 273.15;
/** Levels of the free air, in hPa, from the lowest to the one over the highest mountains. */
const LEVELS = [925, 850, 700, 600, 500, 400];
/** Shares outside of which a forecast is broken: land under snow, which goes from about 10 to 50 % with the season, then cells where some rain falls. */
const USUAL = { snow: [0.03, 0.7], rain: [0.05, 0.4] } as const;

const work = mkdtempSync(join(tmpdir(), "forecast-"));
const curl = (...args: string[]) => execFileSync("curl", ["--fail", "--silent", "--show-error", "--location", "--retry", "5", "--retry-all-errors", ...args], { maxBuffer: 2 ** 26 });

/** A forecast some hours after its start, on the ground or on levels of the free air. */
function openHour(start: number, hours: number, kind: "sfc" | "pl" = "sfc") {
  const [date, run] = new Date(start * 3600 * 1000).toISOString().replaceAll("-", "").split(/[T:]/);
  const name = `${SOURCE}/${date}/${run}z/ifs/0p1/oper/${date}${run}0000-${hours}h-oper-fc-${kind}`;
  const fields = curl(`${name}.index`).toString().trim().split("\n").map((line) => JSON.parse(line));
  return (wanted: string, level?: number) => {
    const { _offset: from, _length: length } = fields.find(({ param, levelist }) => param === wanted && (!level || +levelist === level));
    const [packed, plain] = [join(work, "packed"), join(work, "plain")];
    curl("--range", `${from}-${from + length - 1}`, "--output", packed, `${name}.grib2`);
    execFileSync("grib_set", ["-r", "-s", "packingType=grid_ieee", packed, plain]);
    return readField(readFileSync(plain));
  };
}

/** Hours from the start of a forecast to the end of the last day of snow. */
const lastHour = (start: number) => LAYERS.snow.hours * (stepOf("snow", start) + LAYERS.snow.steps) - start;

/** Start of the last forecast that is whole. */
function openLast() {
  const last = Math.floor(hourOf(Date.now()) / EVERY) * EVERY;
  for (const start of [last, last - EVERY]) {
    try {
      openHour(start, lastHour(start));
      return start;
    } catch {}
  }
  return last - 2 * EVERY;
}

const start = openLast();
const ground = openHour(start, 0);
const model = new Model(ground("z").map((value) => value / GRAVITY), ground("lsm"));
rmSync(PUBLIC + FORECAST.split("{")[0], { recursive: true, force: true });

/** Writes the tiles of a layer for a step, counted from the start of the forecast. */
function write(layer: LayerName, step: number, about: Step) {
  let size = 0;
  for (let zoom = 0; zoom <= FINEST; zoom++) {
    for (const [x, y] of squareOf(0, 0, 2 ** zoom)) {
      const places = Array.from({ length: SAMPLES }, (_, i) => fromTile([x + i / (SAMPLES - 1), y + i / (SAMPLES - 1)], zoom));
      const file = gzipSync(pack(layer, start, (sample) => model.at(about, places[sample % SAMPLES][0], places[Math.floor(sample / SAMPLES)][1])), { level: 9 });
      const parts = { layer, step: stepOf(layer, start) + step, z: zoom, x, y };
      const name = PUBLIC + FORECAST.replace(/{(\w+)}/g, (_, part: keyof typeof parts) => `${parts[part]}`);
      mkdirSync(dirname(name), { recursive: true });
      writeFileSync(name, file);
      size += file.length;
    }
  }
  console.log(`${layer} ${step}: ${(size / 1e6).toFixed(2)} MB`);
}

function check(layer: keyof typeof USUAL, share: number) {
  const [least, most] = USUAL[layer];
  if (!(share > least && share < most)) throw new Error(`${layer} on ${Math.round(share * 100)} % of the cells.`);
}

const depthAfter = (hours: number) => {
  const read = openHour(start, hours);
  return depthOf(read("sd"), read("rsn"));
};
let depths = depthAfter(0);
for (let step = 0; step < LAYERS.snow.steps; step++) {
  const after = depthAfter(lastHour(start) - LAYERS.snow.hours * (LAYERS.snow.steps - 1 - step));
  // New snow of the day counts, and so does what melts during it.
  const snow = model.snowOf(mostOf(depths, after));
  if (!step) check("snow", model.shareUnder(snow));
  write("snow", step, snow);
  depths = after;
}

/** What makes the rain and the gusts at an hour. */
function readAir(hours: number) {
  const [read, over] = [openHour(start, hours), openHour(start, hours, "pl")];
  function* levels() {
    for (const level of LEVELS) yield { heights: over("gh", level), values: speedOf(over("u", level), over("v", level)) };
  }
  return { fallen: read("tp"), temperature: read("2t"), gusts: read("10fg"), wind: aloft(model.free, levels()) };
}
let air = readAir(0);
for (let step = 0; step < LAYERS.rain.steps; step++) {
  const [before, after] = [air, readAir((step + 1) * LAYERS.rain.hours)];
  const rain = model.rainOf(after.fallen.map((water, i) => (water - before.fallen[i]) * 1000), after.temperature.map((value, i) => (value + before.temperature[i]) / 2 - FREEZING));
  if (!step) check("rain", rain.values.filter(Boolean).length / rain.values.length);
  write("rain", step, rain);
  write("gusts", step, model.gustsOf(mostOf(before.gusts, after.gusts), mostOf(before.wind, after.wind)));
  air = after;
}
rmSync(work, { recursive: true });
console.log(`Forecast of ${new Date(start * 3600 * 1000).toISOString()}`);
