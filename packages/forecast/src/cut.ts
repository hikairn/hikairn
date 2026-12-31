import { execFile } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { gzipSync } from "node:zlib";
import PQueue from "p-queue";
import { fillIn, fromTile, squareOf } from "@hikairn/engine";
import { readField } from "./grib.ts";
import { aloft, depthOf, Model, mostOf, speedOf, type Step } from "./model.ts";
import {
  FORECAST_ZOOM,
  FORECAST,
  hourOf,
  type LayerName,
  LAYERS,
  pack,
  SAMPLES,
  stepAt,
  timeOf,
} from "./tiles.ts";

/**
 * Forecasts of ECMWF, in its public copy at Google. Its own server takes ten times as long, and
 * often closes the connection.
 */
const SOURCE = "https://storage.googleapis.com/ecmwf-open-data";
/** Where the site finds the files. */
const PUBLIC = fileURLToPath(new URL("../../../apps/web/public", import.meta.url));
/** Hours between two forecasts, and how many of the last ones are tried. */
const [EVERY, TRIED] = [6, 6];
/** What turns a height of the model into meters. */
const GRAVITY = 9.80665;
/** How hard files are compressed. The most, 9, takes five times as long to save 3 %. */
const PRESSED = 7;
/** Degrees at which water freezes, from the lowest temperature that there is. */
const FREEZING = 273.15;
/** Levels of the free air, in hPa, from the lowest to the one over the highest mountains. */
const LEVELS = [925, 850, 700, 600, 500, 400];
/**
 * Shares outside of which a forecast is broken: land under snow, which goes from about 10 to 50 %
 * with the season, then cells where some rain falls, and those that clouds mostly cover.
 */
const USUAL = { snow: [0.03, 0.7], rain: [0.05, 0.4], clouds: [0.3, 0.9] } as const;

/** Fields loaded and unpacked at the same time. */
const queue = new PQueue({ concurrency: 8 });

const work = mkdtempSync(join(tmpdir(), "forecast-"));
const run = promisify(execFile);
const curl = async (...args: string[]) =>
  (
    await run(
      "curl",
      ["--silent", "--show-error", "--location", "--retry", "5", "--retry-all-errors", ...args],
      { maxBuffer: 2 ** 26 },
    )
  ).stdout;
const isThere = async (address: string) =>
  (await curl("--head", "--output", "/dev/null", "--write-out", "%{http_code}", address)) === "200";

/**
 * Address of a forecast some hours after its start, on the ground or on levels of the free air,
 * without its ending.
 */
function addressOf(start: number, hours: number, kind: "sfc" | "pl" = "sfc") {
  const [date, run] = new Date(timeOf(start)).toISOString().replaceAll("-", "").split(/[T:]/);
  return `${SOURCE}/${date}/${run}z/ifs/0p1/oper/${date}${run}0000-${hours}h-oper-fc-${kind}`;
}

async function openHour(...about: Parameters<typeof addressOf>) {
  const name = addressOf(...about);
  const fields = (await curl("--fail", `${name}.index`))
    .trim()
    .split("\n")
    .map((line) => JSON.parse(line));
  return (wanted: string, level?: number) =>
    queue.add(async () => {
      const { _offset: from, _length: length } = fields.find(
        ({ param, levelist }) => param === wanted && (!level || +levelist === level),
      );
      const [packed, plain] = ["packed", "plain"].map((state) =>
        join(work, `${about.join("-")}-${wanted}-${level}-${state}`),
      );
      await curl(
        "--fail",
        "--range",
        `${from}-${from + length - 1}`,
        "--output",
        packed,
        `${name}.grib2`,
      );
      await run("grib_set", ["-r", "-s", "packingType=grid_ieee", packed, plain]);
      const field = readField(readFileSync(plain));
      for (const file of [packed, plain]) rmSync(file);
      return field;
    });
}

/** Hours from the start of a forecast to the end of the last step of a layer. */
const lastHour = (layer: LayerName, start: number) =>
  LAYERS[layer].hours * (stepAt(layer, start) + LAYERS[layer].steps) - start;

/**
 * Start of the last forecast that goes far enough for a layer. Those of midnight and of noon,
 * universal time, go further than the two others.
 */
async function findLast(layer: LayerName) {
  const last = Math.floor(hourOf(Date.now()) / EVERY) * EVERY;
  for (let i = 0; i < TRIED; i++) {
    const start = last - i * EVERY;
    if (await isThere(`${addressOf(start, lastHour(layer, start))}.index`)) return start;
  }
  throw new Error(`No forecast goes far enough for ${layer}.`);
}

const starts = { snow: await findLast("snow"), air: await findLast("rain") };
const ground = await openHour(starts.air, 0);
const model = new Model(
  (await ground("z")).map((value) => value / GRAVITY),
  await ground("lsm"),
);
rmSync(PUBLIC + FORECAST.split("{")[0], { recursive: true, force: true });

/** Writes the tiles of a layer for a step, counted from the start of its forecast. */
function write(layer: LayerName, start: number, step: number, about: Step) {
  let size = 0;
  for (let zoom = 0; zoom <= FORECAST_ZOOM; zoom++) {
    for (const [x, y] of squareOf(0, 0, 2 ** zoom)) {
      const places = Array.from({ length: SAMPLES }, (_, i) =>
        fromTile([x + i / (SAMPLES - 1), y + i / (SAMPLES - 1)], zoom),
      );
      const file = gzipSync(
        pack(layer, start, (sample) =>
          model.at(about, places[sample % SAMPLES][0], places[Math.floor(sample / SAMPLES)][1]),
        ),
        { level: PRESSED },
      );
      const name =
        PUBLIC + fillIn(FORECAST, { layer, step: stepAt(layer, start) + step, z: zoom, x, y });
      mkdirSync(dirname(name), { recursive: true });
      writeFileSync(name, file);
      size += file.length;
    }
  }
  console.log(`${layer} ${step}: ${(size / 1e6).toFixed(2)} MB`);
}

function check(layer: keyof typeof USUAL, share: number) {
  const [least, most] = USUAL[layer];
  if (!(share > least && share < most))
    throw new Error(`${layer} on ${Math.round(share * 100)} % of the cells.`);
}

const depthAfter = async (hours: number) => {
  const read = await openHour(starts.snow, hours);
  return depthOf(...(await Promise.all([read("sd"), read("rsn")])));
};
let depths = await depthAfter(0);
for (let step = 0; step < LAYERS.snow.steps; step++) {
  const after = await depthAfter(
    lastHour("snow", starts.snow) - LAYERS.snow.hours * (LAYERS.snow.steps - 1 - step),
  );
  // New snow of the day counts, and so does what melts during it.
  const snow = model.snowOf(mostOf(depths, after));
  if (!step) check("snow", model.shareUnder(snow));
  write("snow", starts.snow, step, snow);
  depths = after;
}

/**
 * Hours that a forecast tells one by one. Further, its gusts are those of three hours, under
 * another name.
 */
const HOURLY = 90;
/** What makes the rain, the gusts and the clouds at an hour. */
async function readAir(hours: number) {
  const [read, over] = await Promise.all([
    openHour(starts.air, hours),
    openHour(starts.air, hours, "pl"),
  ]);
  const levels = LEVELS.map(async (level) => {
    const [heights, east, north] = await Promise.all([
      over("gh", level),
      over("u", level),
      over("v", level),
    ]);
    return { heights, values: speedOf(east, north) };
  });
  const [fallen, temperature, gusts, clouds] = await Promise.all([
    read("tp"),
    read("2t"),
    read(hours > HOURLY ? "10fg3" : "10fg"),
    read("tcc"),
  ]);
  return { fallen, temperature, gusts, clouds, wind: aloft(model.free, await Promise.all(levels)) };
}
let air = await readAir(0);
for (let step = 0; step < LAYERS.rain.steps; step++) {
  const [before, after] = [air, await readAir((step + 1) * LAYERS.rain.hours)];
  const rain = model.rainOf(
    after.fallen.map((water, i) => (water - before.fallen[i]) * 1000),
    after.temperature.map((value, i) => (value + before.temperature[i]) / 2 - FREEZING),
  );
  if (!step) check("rain", rain.values.filter(Boolean).length / rain.values.length);
  write("rain", starts.air, step, rain);
  write(
    "gusts",
    starts.air,
    step,
    model.gustsOf(mostOf(before.gusts, after.gusts), mostOf(before.wind, after.wind)),
  );
  const clouds = model.cloudsOf(before.clouds, after.clouds);
  if (!step)
    check("clouds", clouds.values.filter((share) => share > 50).length / clouds.values.length);
  write("clouds", starts.air, step, clouds);
  air = after;
}
rmSync(work, { recursive: true });
for (const [name, start] of Object.entries(starts))
  console.log(`${name}: forecast of ${new Date(timeOf(start)).toISOString()}`);
