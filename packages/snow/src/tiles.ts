import { clamp } from "@hikairn/engine";

/** Files of the snow, one for each tile of the map, with all the days in it. */
export const SNOW = "/snow/{z}/{x}/{y}.bin";
/** Finest zoom of these tiles. A sample is then as wide as a cell of the model, 0.1 degree. */
export const FINEST = 4;
/** Samples across a tile. Those of its sides are also in the next tiles, so that nothing shows between two of them. */
export const SAMPLES = 257;
/** Days in a file, the one of its forecast being the first. */
export const DAYS = 8;
/** Days after which a forecast is too old to say anything. */
const LASTS = 3;

/** Depth from which there is snow to show, in meters. */
export const SOME = 0.05;
/** Where the model has snow, the correction with the altitude always leaves this much of it, in meters, or all of it if there is less. */
export const LEFT = 0.1;

/** Snow of a place: its depth at the altitude of the model there, how much deeper it gets with each meter of altitude, and that altitude, all in meters. */
export interface Sample {
  depth: number;
  gain: number;
  altitude: number;
}

/** What a byte stands for where nobody knows. */
const UNKNOWN = 128;
/** Most that a byte can say. Its steps are the finest close to nothing. */
const [DEEPEST, STEEPEST] = [5, 0.01];
const write = (value: number, most: number) => Math.round(Math.sqrt(clamp(value / most)) * (UNKNOWN - 1));
const read = (byte: number, most: number) => (byte / (UNKNOWN - 1)) ** 2 * most;
/** Meters between two altitudes that a byte can say. Depths are given at these ones, so nothing is lost. */
const ALTITUDE_STEP = 32;

const PLANE = SAMPLES * SAMPLES;
/** The day of the forecast takes two bytes. The altitudes come next, then the depths and the gains of each day. */
const HEAD = 2;
const planeAt = (place: number) => HEAD + place * PLANE;
const SIZE = planeAt(1 + 2 * DAYS);

const DAY = 24 * 3600 * 1000;
/** Days from 1970 to a date such as 2026-12-30. */
export const dayNumber = (date: string) => Date.parse(date) / DAY;

/** Keeps what changes from each day to the next, then from each sample to the next, or goes back. Files are then half as large once compressed. */
function toChanges(bytes: Uint8Array) {
  for (let i = SIZE - 1; i >= planeAt(3); i--) bytes[i] -= bytes[i - 2 * PLANE];
  for (let i = SIZE - 1; i > HEAD; i--) bytes[i] -= bytes[i - 1];
}
function fromChanges(bytes: Uint8Array) {
  for (let i = HEAD + 1; i < SIZE; i++) bytes[i] += bytes[i - 1];
  for (let i = planeAt(3); i < SIZE; i++) bytes[i] += bytes[i - 2 * PLANE];
}

/** Writes a file, from the snow of each sample on each day, or `null` where nobody knows. */
export function pack(first: number, at: (sample: number, day: number) => Sample | null) {
  const bytes = new Uint8Array(SIZE);
  bytes.set([first & 255, first >> 8]);
  for (let sample = 0; sample < PLANE; sample++) {
    for (let day = 0; day < DAYS; day++) {
      const place = planeAt(1 + 2 * day) + sample;
      const snow = at(sample, day);
      if (!snow) {
        bytes[place] = UNKNOWN;
        continue;
      }
      const altitude = Math.round(Math.max(snow.altitude, 0) / ALTITUDE_STEP);
      const gain = write(snow.gain, STEEPEST);
      bytes[place] = write(snow.depth + (altitude * ALTITUDE_STEP - snow.altitude) * snow.gain, DEEPEST);
      bytes[place + PLANE] = gain;
      // Where the depth is the same at any altitude, there is none to write.
      if (gain) bytes[planeAt(0) + sample] = altitude;
    }
  }
  toChanges(bytes);
  return bytes;
}

/** Opens a file that was compressed. */
export async function open(file: ReadableStream<Uint8Array<ArrayBuffer>>) {
  const bytes = new Uint8Array(await new Response(file.pipeThrough(new DecompressionStream("gzip"))).arrayBuffer());
  fromChanges(bytes);
  return bytes;
}

/** Whether what a file says still holds, on some day. */
export const isFresh = (bytes: Uint8Array, today: number) => today - (bytes[0] + bytes[1] * 256) < LASTS;

/**
 * Snow of a day, or `null` when the file does not hold it. For each sample: the depth that the line would give at the level of the sea, what it
 * gains with each meter, the least depth that is left, then 1 where the snow is known and 0 elsewhere. All of them can be read between two samples.
 */
export function snowOn(bytes: Uint8Array, date: number) {
  const day = date - (bytes[0] + bytes[1] * 256);
  if (day < 0 || day >= DAYS) return null;
  const numbers = new Float32Array(4 * PLANE);
  const place = planeAt(1 + 2 * day);
  for (let sample = 0; sample < PLANE; sample++) {
    if (bytes[place + sample] === UNKNOWN) continue;
    const depth = read(bytes[place + sample], DEEPEST);
    const gain = read(bytes[place + PLANE + sample], STEEPEST);
    numbers.set([depth - gain * bytes[planeAt(0) + sample] * ALTITUDE_STEP, gain, Math.min(depth, LEFT), 1], 4 * sample);
  }
  return numbers;
}

/** Depth at an altitude from four of these numbers, as the map works it out, or `null` where nobody knows. */
export const depthAt = ([start, gain, least, known]: ArrayLike<number> & Iterable<number>, altitude: number) =>
  (known < 0.5 ? null : Math.max((start + gain * altitude) / known, least / known));

/** The same at a part of the tile, from 0 to 1 across and down, between its samples. */
export function depthIn(numbers: Float32Array, [across, down]: readonly [number, number], altitude: number) {
  const [column, row] = [across, down].map((part) => Math.min(Math.floor(part * (SAMPLES - 1)), SAMPLES - 2));
  const [right, below] = [across * (SAMPLES - 1) - column, down * (SAMPLES - 1) - row];
  const corners = [(1 - right) * (1 - below), right * (1 - below), (1 - right) * below, right * below];
  const read = [0, 1, 2, 3].map((number) => corners.reduce((sum, share, i) => sum + share * numbers[4 * ((row + (i >> 1)) * SAMPLES + column + (i % 2)) + number], 0));
  return depthAt(read, altitude);
}
