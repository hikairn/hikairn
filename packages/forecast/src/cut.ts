import { mkdirSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { fillIn, fromTile, squareOf } from "@hikairn/engine";
import sharp, { type OutputInfo } from "sharp";
import { findLast, openForecast } from "./icon.ts";
import { level, Model, mostOf, sampleOf, speedOf, type Step, waterBetween } from "./model.ts";
import {
  AIR,
  FORECAST,
  FORECAST_ZOOM,
  type LayerName,
  LAYERS,
  pack,
  PICTURE,
  SAMPLES,
  stepAt,
  timeOf,
} from "./tiles.ts";
import { type Blends, Triangles } from "./triangles.ts";

/** What is sent, along with its rules. */
const PUBLIC = fileURLToPath(new URL("../public", import.meta.url));
/** Degrees at which water freezes, from the lowest temperature that there is. */
const FREEZING = 273.15;
/** It must go as far as the end of the last step of the air. */
const start = await findLast((start) => AIR.hours * (stepAt("rain", start) + AIR.steps) - start);
const read = openForecast(start);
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
const USUAL: Record<
  LayerName,
  [share: (about: Step) => number, least: number, most: number] | null
> = {
  snow: [(about) => model.shareUnder(about), 0.03, 0.7],
  rain: [(about) => shareOf(about, (water) => water > 0), 0.05, 0.4],
  clouds: [(about) => shareOf(about, (share) => share > 50), 0.3, 0.9],
  // What is usual for these is still to be measured.
  temperature: null,
  gusts: null,
  storms: null,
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
async function write(layer: LayerName, step: number, about: Step, blends: Blends) {
  if (!step) check(layer, about);
  const files: Promise<OutputInfo>[] = [];
  for (let zoom = 0; zoom <= FORECAST_ZOOM; zoom++) {
    const apart = 2 ** (FORECAST_ZOOM - zoom);
    for (const [x, y] of squareOf(0, 0, 2 ** zoom)) {
      const pixels = pack(layer, start, (sample) => {
        const column = (x * (SAMPLES - 1) + (sample % SAMPLES)) * apart;
        const row = (y * (SAMPLES - 1) + Math.floor(sample / SAMPLES)) * apart;
        // The last column of the world is its first one again.
        return sampleOf(about, blends, row * ACROSS + (column % ACROSS));
      });
      const place = { layer, step: stepAt(layer, start) + step, z: zoom, x, y };
      const name = PUBLIC + fillIn(FORECAST, place);
      mkdirSync(dirname(name), { recursive: true });
      files.push(sharp(pixels, { raw: PICTURE }).webp({ lossless: true }).toFile(name));
    }
  }
  const size = (await Promise.all(files)).reduce((sum, file) => sum + file.size, 0);
  console.log(`${layer} ${step}: ${(size / 1e6).toFixed(2)} MB`);
}

/** The snow of a day is that of noon, universal time, or of the start when it came later. */
const NOON = 12;
for (let step = 0; step < LAYERS.snow.steps; step++) {
  const noon = LAYERS.snow.hours * (stepAt("snow", start) + step) + NOON - start;
  await write("snow", step, model.snowOf(await read("snow", Math.max(noon, 0))), onLand);
}

/** What makes the layers of the air at an hour. */
async function readAir(hours: number) {
  const [fallen, temperature, clouds, energy, wind] = await Promise.all([
    read("fallen", hours),
    read("temperature", hours),
    read("clouds", hours),
    read("energy", hours),
    Promise.all([read("east", hours), read("north", hours)]).then((parts) => speedOf(...parts)),
  ]);
  return { fallen, temperature, clouds, energy, wind };
}
type Air = Awaited<ReturnType<typeof readAir>>;
/** The strongest gusts of a step, from those of each of its hours. */
const gustsIn = async (step: number) =>
  mostOf(
    ...(await Promise.all(
      Array.from({ length: AIR.hours }, (_, i) => read("gusts", step * AIR.hours + i + 1)),
    )),
  );
/** In degrees. */
const warmthOf = (before: Air, after: Air) =>
  meanOf(before.temperature, after.temperature).map((kelvin) => kelvin - FREEZING);
/** How each layer of the air is worked out for a step, from its start, its end and its gusts. */
const MAKE: Record<
  Exclude<LayerName, "snow">,
  (before: Air, after: Air, gusts: Float32Array<ArrayBuffer>) => Step
> = {
  rain: (before, after) =>
    model.rainOf(waterBetween(before.fallen, after.fallen), warmthOf(before, after)),
  gusts: (before, after, gusts) => model.gustsOf(gusts, mostOf(before.wind, after.wind)),
  clouds: (before, after) => level(meanOf(before.clouds, after.clouds)),
  temperature: (before, after) => model.temperatureOf(warmthOf(before, after)),
  storms: (before, after) => {
    const water = waterBetween(before.fallen, after.fallen);
    return level(mostOf(before.energy, after.energy).map((energy, i) => energy * water[i]));
  },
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
    await write(layer as LayerName, step, make(before, after, gusts), everywhere);
  before = after;
}
console.log(`Forecast of ${new Date(timeOf(start)).toISOString()}`);
