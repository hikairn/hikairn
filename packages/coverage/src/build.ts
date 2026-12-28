import { cpSync, mkdirSync, rmSync } from "node:fs";
import { availableParallelism, constants, setPriority } from "node:os";
import { fileURLToPath } from "node:url";
import { Worker } from "node:worker_threads";
import { type LonLat, REACH, toTile, worldMetres } from "@rando/engine";
import pLimit from "p-limit";
import sharp from "sharp";
import type { Task } from "./draw.worker.ts";
import { FIRST, LAST, SIZE } from "./pictures.ts";
import { CACHE, loadAntennas } from "./registers.ts";

/** Where the site finds them. They are drawn elsewhere first, so that a failure leaves the last ones in place. */
const PICTURES = fileURLToPath(new URL("../../../apps/web/public/reception", import.meta.url));
const DRAFT = fileURLToPath(new URL("pictures", CACHE));

/** Antennas of each picture that they reach, by its column and row. */
function byPicture(antennas: LonLat[]) {
  const pictures = new Map<string, LonLat[]>();
  for (const antenna of antennas) {
    const [column, row] = toTile(antenna, LAST);
    const reach = (REACH / worldMetres(antenna[1])) * 2 ** LAST;
    for (let x = Math.floor(column - reach); x <= column + reach; x++) {
      for (let y = Math.max(Math.floor(row - reach), 0); y <= Math.min(row + reach, 2 ** LAST - 1); y++) {
        const key = `${(x + 2 ** LAST) % 2 ** LAST}/${y}`;
        const reached = pictures.get(key);
        if (reached) reached.push(antenna);
        else pictures.set(key, [antenna]);
      }
    }
  }
  return pictures;
}

/** Draws the pictures of the last zoom, on every core. */
async function drawAll(pictures: Map<string, LonLat[]>) {
  // The longest first, so that all the cores end together.
  const queue = [...pictures].sort(([, a], [, b]) => a.length - b.length);
  await Promise.all(Array.from({ length: availableParallelism() }, () => new Promise<void>((done, fail) => {
    const worker = new Worker(new URL("./draw.worker.ts", import.meta.url));
    const next = () => {
      const task = queue.pop();
      if (!task) return void worker.terminate().then(() => done());
      const [x, y] = task[0].split("/").map(Number);
      worker.postMessage({ x, y, antennas: task[1], folder: DRAFT } satisfies Task);
    };
    worker.on("message", next).on("error", fail);
    next();
  })));
}

/** Puts four pictures of a zoom together to make each one of the zoom before. */
async function drawBefore(zoom: number, children: Set<string>) {
  const parents = new Set([...children].map((key) => key.split("/").map((value) => Number(value) >> 1).join("/")));
  const limit = pLimit(availableParallelism());
  await Promise.all([...parents].map((key) => limit(async () => {
    const [x, y] = key.split("/").map(Number);
    const parts = [0, 1, 2, 3].map((i) => [i % 2, i >> 1]).filter(([right, low]) => children.has(`${2 * x + right}/${2 * y + low}`));
    const inputs = await Promise.all(parts.map(async ([right, low]) => ({
      input: await sharp(`${DRAFT}/${zoom + 1}/${2 * x + right}/${2 * y + low}.webp`).resize(SIZE / 2).png().toBuffer(), left: (right * SIZE) / 2, top: (low * SIZE) / 2,
    })));
    mkdirSync(`${DRAFT}/${zoom}/${x}`, { recursive: true });
    await sharp({ create: { width: SIZE, height: SIZE, channels: 4, background: "transparent" } }).composite(inputs).webp({ lossless: true }).toFile(`${DRAFT}/${zoom}/${x}/${y}.webp`);
  })));
  return parents;
}

// The world takes long, so everything else on the computer goes first.
setPriority(constants.priority.PRIORITY_LOW);
const antennas = await loadAntennas();
const pictures = byPicture(antennas);
console.log(`${antennas.length} antennas, ${pictures.size} pictures`);
rmSync(DRAFT, { recursive: true, force: true });
await drawAll(pictures);
let drawn = new Set(pictures.keys());
for (let zoom = LAST - 1; zoom >= FIRST; zoom--) drawn = await drawBefore(zoom, drawn);
rmSync(PICTURES, { recursive: true, force: true });
cpSync(DRAFT, PICTURES, { recursive: true });
