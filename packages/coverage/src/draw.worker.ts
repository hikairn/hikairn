import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { parentPort, threadId } from "node:worker_threads";
import { decodeTerrarium, fromTile, type LonLat, REACH, RECEPTION, receptionOn, TILE_SIZE, toTile, worldMetres } from "@rando/engine";
import pRetry from "p-retry";
import sharp from "sharp";
import { CACHE } from "./antennas.ts";
import { COLOURS, LAST, SIZE } from "./pictures.ts";

/** Relief with pixels as wide as those of the pictures, and its tiles across one of them. */
const RELIEF = LAST + Math.log2(SIZE / TILE_SIZE);
const WITHIN = SIZE / TILE_SIZE;

/** Heights of a tile of relief, or nothing at sea. They do not change, so they are kept. */
async function heightsOf(x: number, y: number) {
  const file = new URL(`relief/${RELIEF}-${x}-${y}.webp`, CACHE);
  if (!existsSync(file)) {
    const answer = await fetch(`https://tiles.mapterhorn.com/${RELIEF}/${x}/${y}.webp`);
    if (!answer.ok && answer.status !== 404) throw new Error(`Relief ${x}/${y}: ${answer.status}`);
    mkdirSync(new URL("relief/", CACHE), { recursive: true });
    // Other workers may read it at any time, so it only takes its name once it is whole.
    const part = new URL(`${file}.${threadId}`);
    writeFileSync(part, answer.ok ? await answer.bytes() : "");
    renameSync(part, file);
  }
  const picture = readFileSync(file);
  return picture.length ? decodeTerrarium(await sharp(picture).removeAlpha().raw().toBuffer(), 3) : null;
}

export interface Task {
  x: number;
  y: number;
  /** Antennas that reach the picture. */
  antennas: LonLat[];
  folder: string;
}

parentPort!.on("message", async ({ x, y, antennas, folder }: Task) => {
  const metres = worldMetres(fromTile([x, y + 0.5], LAST)[1]) / 2 ** LAST / SIZE;
  // As many tiles around the picture as antennas can reach.
  const around = Math.ceil(REACH / metres / TILE_SIZE);
  const across = WITHIN + 2 * around;
  const side = across * TILE_SIZE;
  const [west, north] = [x * WITHIN - around, y * WITHIN - around];
  const heights = new Float32Array(side * side);
  await Promise.all(Array.from({ length: across * across }, async (_, i) => {
    const [aside, below] = [i % across, Math.floor(i / across)];
    if (north + below < 0 || north + below >= 2 ** RELIEF) return;
    const tile = await pRetry(() => heightsOf((west + aside + 2 ** RELIEF) % 2 ** RELIEF, north + below));
    for (let row = 0; tile && row < TILE_SIZE; row++) heights.set(tile.subarray(row * TILE_SIZE, (row + 1) * TILE_SIZE), (below * TILE_SIZE + row) * side + aside * TILE_SIZE);
  }));

  // Those on the same pixel count once.
  const places = new Map(antennas.map((antenna) => {
    const [column, row] = toTile(antenna, RELIEF);
    const place = [Math.floor((column - west) * TILE_SIZE), Math.floor((row - north) * TILE_SIZE)] as const;
    return [place[1] * side + place[0], place];
  }));
  const margin = around * TILE_SIZE;
  // In any order, the result is the same. Mixed, the first ones cover most of a town, and the others are skipped.
  const mixed = [...places.values()].filter((place) => place.every((value) => value >= 0 && value < side)).map((place) => [Math.random(), place] as const).sort(([a], [b]) => a - b);
  const levels = receptionOn({ heights, side, metres }, mixed.map(([, place]) => place), margin);
  const pixels = new Uint8ClampedArray(SIZE * SIZE * 4);
  for (let i = 0; i < SIZE * SIZE; i++) {
    const level = levels[(Math.floor(i / SIZE) + margin) * side + (i % SIZE) + margin];
    const colour = COLOURS[RECEPTION.findIndex(({ signal }) => level >= signal)];
    if (colour) pixels.set(colour, i * 4);
  }
  mkdirSync(`${folder}/${LAST}/${x}`, { recursive: true });
  await sharp(pixels, { raw: { width: SIZE, height: SIZE, channels: 4 } }).webp({ lossless: true }).toFile(`${folder}/${LAST}/${x}/${y}.webp`);
  parentPort!.postMessage(null);
});
