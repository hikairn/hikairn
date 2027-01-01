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
import { Model, mostOf, sampleOf, speedOf, type Step } from "./model.ts";
import {
  AIR,
  FORECAST,
  FORECAST_ZOOM,
  hourOf,
  type LayerName,
  LAYERS,
  pack,
  SAMPLES,
  stepAt,
  timeOf,
} from "./tiles.ts";
import { type Blends, Triangles } from "./triangles.ts";

/** Forecasts of the ICON model for the whole world, from the German weather service. */
const SOURCE = "https://opendata.dwd.de/weather/nwp/v1/m/icon/p";
/** What is sent, along with its rules. */
const PUBLIC = fileURLToPath(new URL("../public", import.meta.url));
/** Hours between two forecasts, and how many of them are kept there. */
const [EVERY, KEPT] = [6, 4];
/** How hard files are compressed. The most, 9, takes five times as long to save 3 %. */
const PRESSED = 7;
/** Degrees at which water freezes, from the lowest temperature that there is. */
const FREEZING = 273.15;
/** Level of the model whose wind is that of the free air, about 1000 m over the mountains. */
const FREE = 106;
/** What is read, by its name there. The levels of the model follow the ground. */
const FIELDS = {
  height: "HSURF",
  land: "FR_LAND",
  latitude: "CLAT",
  longitude: "CLON",
  bottom: `HHL/lvt1/150/lv1/${FREE + 1}`,
  top: `HHL/lvt1/150/lv1/${FREE}`,
  fallen: "TOT_PREC",
  temperature: "T_2M",
  clouds: "CLCT",
  energy: "CAPE_ML",
  gusts: "VMAX_10M",
  east: `U/lvt1/150/lv1/${FREE}`,
  north: `V/lvt1/150/lv1/${FREE}`,
  snow: "H_SNOW",
};
type FieldName = keyof typeof FIELDS;

/** Files loaded and unpacked at the same time. */
const queue = new PQueue({ concurrency: 8 });

const work = mkdtempSync(join(tmpdir(), "forecast-"));
const run = promisify(execFile);
const curl = async (...args: string[]) =>
  (await run("curl", ["--silent", "--show-error", "--retry", "5", "--retry-all-errors", ...args]))
    .stdout;
const isThere = async (address: string) =>
  (await curl("--head", "--output", "/dev/null", "--write-out", "%{http_code}", address)) === "200";

/** Address of a field some hours after the start of a forecast. */
function addressOf(name: FieldName, start: number, hours: number) {
  const from = encodeURIComponent(new Date(timeOf(start)).toISOString().slice(0, 16));
  return `${SOURCE}/${FIELDS[name]}/r/${from}/s/PT${String(hours).padStart(3, "0")}H00M.grib2`;
}

/** Hours from the start of a forecast to the end of the last step of the air. */
const lastHour = (start: number) => AIR.hours * (stepAt("rain", start) + AIR.steps) - start;

/** Start of the last forecast that is all there. */
async function findLast() {
  const last = Math.floor(hourOf(Date.now()) / EVERY) * EVERY;
  for (let i = 0; i < KEPT; i++) {
    const start = last - i * EVERY;
    const ends = (["fallen", "temperature", "clouds", "energy", "gusts", "north"] as const).map(
      (name) => isThere(addressOf(name, start, lastHour(start))),
    );
    if ((await Promise.all(ends)).every(Boolean)) return start;
  }
  throw new Error("No forecast goes far enough.");
}

const start = await findLast();
/** A field some hours after the start, triangle by triangle. */
const read = (name: FieldName, hours = 0) =>
  queue.add(async () => {
    const [packed, plain] = ["packed", "plain"].map((state) =>
      join(work, `${name}-${hours}-${state}`),
    );
    await curl("--fail", "--output", packed, addressOf(name, start, hours));
    await run("grib_set", ["-r", "-s", "packingType=grid_ieee", packed, plain]);
    const field = readField(readFileSync(plain));
    for (const file of [packed, plain]) rmSync(file);
    return field;
  });
/** The mean of two times. */
const meanOf = (one: Float32Array, other: Float32Array) =>
  one.map((value, i) => (value + other[i]) / 2);
const triangles = new Triangles(await read("latitude"), await read("longitude"));
const model = new Model(triangles, {
  height: await read("height"),
  land: await read("land"),
  free: meanOf(await read("bottom"), await read("top")),
});

/** Samples of the finest tiles across the world, which are all those of the others too. */
const ACROSS = 2 ** FORECAST_ZOOM * (SAMPLES - 1);
/** What counts at each of them, row by row. */
const blend = (among?: (triangle: number) => boolean) =>
  triangles.blend(
    (ACROSS + 1) * ACROSS,
    (i) => fromTile([(i % ACROSS) / ACROSS, Math.floor(i / ACROSS) / ACROSS], 0),
    among,
  );
const everywhere = blend();
// The snow of a shore is that of its land.
const onLand = blend(model.hasSnow);
rmSync(join(PUBLIC, FORECAST.split("/")[1]), { recursive: true, force: true });

/** Share of the triangles, which are all as large. */
const shareOf = ({ values }: Step, counts: (value: number) => boolean) =>
  values.filter(counts).length / values.length;
/**
 * Shares outside of which a forecast is broken: land under snow, which goes from about 10 to 50 %
 * with the season, then places where some rain falls, and those that clouds mostly cover.
 */
const USUAL: {
  [layer in LayerName]?: [share: (about: Step) => number, least: number, most: number];
} = {
  snow: [(about) => model.shareUnder(about), 0.03, 0.7],
  rain: [(about) => shareOf(about, (water) => water > 0), 0.05, 0.4],
  clouds: [(about) => shareOf(about, (share) => share > 50), 0.3, 0.9],
};
/** Stops when a layer does not look as it usually does. */
function check(layer: LayerName, about: Step) {
  const usual = USUAL[layer];
  if (!usual) return;
  const [shareIn, least, most] = usual;
  const share = shareIn(about);
  if (!(share > least && share < most))
    throw new Error(`${layer} on ${Math.round(share * 100)} % of the world.`);
}

/** Writes the tiles of a layer for a step, counted from the start of the forecast. */
function write(layer: LayerName, step: number, about: Step, blends: Blends) {
  if (!step) check(layer, about);
  let size = 0;
  for (let zoom = 0; zoom <= FORECAST_ZOOM; zoom++) {
    const apart = 2 ** (FORECAST_ZOOM - zoom);
    for (const [x, y] of squareOf(0, 0, 2 ** zoom)) {
      const sampleAt = (sample: number) => {
        const column = (x * (SAMPLES - 1) + (sample % SAMPLES)) * apart;
        const row = (y * (SAMPLES - 1) + Math.floor(sample / SAMPLES)) * apart;
        // The last column of the world is its first one again.
        return sampleOf(about, blends, row * ACROSS + (column % ACROSS));
      };
      const file = gzipSync(pack(layer, start, sampleAt), { level: PRESSED });
      const name =
        PUBLIC + fillIn(FORECAST, { layer, step: stepAt(layer, start) + step, z: zoom, x, y });
      mkdirSync(dirname(name), { recursive: true });
      writeFileSync(name, file);
      size += file.length;
    }
  }
  console.log(`${layer} ${step}: ${(size / 1e6).toFixed(2)} MB`);
}

/** The snow of a day is that of noon, universal time, or of the start when it came later. */
const NOON = 12;
for (let step = 0; step < LAYERS.snow.steps; step++) {
  const noon = LAYERS.snow.hours * (stepAt("snow", start) + step) + NOON - start;
  write("snow", step, model.snowOf(await read("snow", Math.max(noon, 0))), onLand);
}

/** What makes the layers of the air at an hour. */
async function readAir(hours: number) {
  const [fallen, temperature, clouds, energy, east, north] = await Promise.all(
    (["fallen", "temperature", "clouds", "energy", "east", "north"] as const).map((name) =>
      read(name, hours),
    ),
  );
  return { fallen, temperature, clouds, energy, wind: speedOf(east, north) };
}
type Air = Awaited<ReturnType<typeof readAir>>;
/** The strongest gusts of a step, from those of each of its hours. */
const gustsIn = async (step: number) =>
  mostOf(
    ...(await Promise.all(
      Array.from({ length: AIR.hours }, (_, i) => read("gusts", step * AIR.hours + i + 1)),
    )),
  );
/** What falls between two times, in mm. */
const waterOf = (before: Air, after: Air) =>
  after.fallen.map((water, i) => water - before.fallen[i]);
/** In degrees. */
const warmthOf = (before: Air, after: Air) =>
  meanOf(before.temperature, after.temperature).map((kelvin) => kelvin - FREEZING);
/** How each layer of the air is worked out for a step, from its start, its end and its gusts. */
const MAKE: Record<
  Exclude<LayerName, "snow">,
  (before: Air, after: Air, gusts: Float32Array<ArrayBuffer>) => Step
> = {
  rain: (before, after) => model.rainOf(waterOf(before, after), warmthOf(before, after)),
  gusts: (before, after, gusts) => model.gustsOf(gusts, mostOf(before.wind, after.wind)),
  clouds: (before, after) => model.cloudsOf(before.clouds, after.clouds),
  temperature: (before, after) => model.temperatureOf(warmthOf(before, after)),
  storms: (before, after) =>
    model.stormsOf(mostOf(before.energy, after.energy), waterOf(before, after)),
};
/** All that a step needs besides its start. */
const readStep = (step: number) =>
  Promise.all([readAir((step + 1) * AIR.hours), gustsIn(step)] as const);
let [before, coming] = [await readAir(0), readStep(0)];
for (let step = 0; step < AIR.steps; step++) {
  const [after, gusts] = await coming;
  // The next one comes while this one is worked out.
  if (step + 1 < AIR.steps) coming = readStep(step + 1);
  for (const [layer, make] of Object.entries(MAKE))
    write(layer as LayerName, step, make(before, after, gusts), everywhere);
  before = after;
}
rmSync(work, { recursive: true });
console.log(`Forecast of ${new Date(timeOf(start)).toISOString()}`);
