import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import PQueue from "p-queue";
import { insist } from "@hikairn/engine";
import { readField } from "./grib.ts";
import { hourOf, timeOf } from "./tiles.ts";

/** Forecasts of the ICON model for the whole world, from the German weather service. */
const SOURCE = "https://opendata.dwd.de/weather/nwp/v1/m/icon/p";
/** Hours between two forecasts, and how many of them are kept there. */
const [EVERY, KEPT] = [6, 4];

/** Level of the model whose wind is that of the free air, about 1000 m over the mountains. */
const FREE = 106;
/** Levels of the model follow its ground, and are counted from the top. */
const atLevel = (name: string, level: number) => `${name}/lvt1/150/lv1/${level}`;
/** What never changes, by its name there. */
const GROUND = {
  latitude: "CLAT",
  longitude: "CLON",
  height: "HSURF",
  land: "FR_LAND",
  top: atLevel("HHL", FREE),
  bottom: atLevel("HHL", FREE + 1),
};
/** What changes with the hours. */
const WEATHER = {
  fallen: "TOT_PREC",
  temperature: "T_2M",
  clouds: "CLCT",
  energy: "CAPE_ML",
  gusts: "VMAX_10M",
  snow: "H_SNOW",
  east: atLevel("U", FREE),
  north: atLevel("V", FREE),
};
const FIELDS = { ...GROUND, ...WEATHER };
type FieldName = keyof typeof FIELDS;

/** Address of a field some hours after the start of a forecast. */
function addressOf(name: FieldName, start: number, hours: number) {
  const from = encodeURIComponent(new Date(timeOf(start)).toISOString().slice(0, 16));
  return `${SOURCE}/${FIELDS[name]}/r/${from}/s/PT${String(hours).padStart(3, "0")}H00M.grib2`;
}

/** Longest that a file takes, then how long it is asked for again, in milliseconds. */
const [LONGEST, PATIENCE] = [60_000, 600_000];
async function download(address: string) {
  const end = Date.now() + PATIENCE;
  const file = await insist(
    async () => {
      const answer = await fetch(address, { signal: AbortSignal.timeout(LONGEST) });
      if (!answer.ok) throw new Error(`${answer.status} for ${address}`);
      return new Uint8Array(await answer.arrayBuffer());
    },
    () => Date.now() < end,
  );
  if (!file) throw new Error(`Nothing came from ${address}`);
  return file;
}

const run = promisify(execFile);
/** Numbers of a file, which only ecCodes can unpack. */
async function unpack(file: Uint8Array) {
  const folder = await mkdtemp(join(tmpdir(), "forecast-"));
  const [packed, plain] = ["packed", "plain"].map((name) => join(folder, name));
  await writeFile(packed, file);
  await run("grib_set", ["-r", "-s", "packingType=grid_ieee", packed, plain]);
  const field = readField(await readFile(plain));
  await rm(folder, { recursive: true });
  return field;
}

/** Start of the last forecast that is all there, up to some hours after it. */
export async function findLast(lastHour: (start: number) => number) {
  const last = Math.floor(hourOf(Date.now()) / EVERY) * EVERY;
  for (let start = last; start > last - KEPT * EVERY; start -= EVERY) {
    const answers = await Promise.all(
      (Object.keys(WEATHER) as FieldName[]).map((name) =>
        fetch(addressOf(name, start, lastHour(start)), { method: "HEAD" }),
      ),
    );
    if (answers.every(({ ok }) => ok)) return start;
  }
  throw new Error("No forecast goes far enough.");
}

/** Files loaded and unpacked at the same time. */
const queue = new PQueue({ concurrency: 8 });
/** Reads the fields of a forecast some hours after its start, triangle by triangle. */
export const openForecast =
  (start: number) =>
  (name: FieldName, hours = 0) =>
    queue.add(async () => unpack(await download(addressOf(name, start, hours))));
