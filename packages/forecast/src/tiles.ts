import { clamp } from "@hikairn/engine";

/**
 * Files of the forecast, one for each layer, step of time and tile of the map. They have a site of
 * their own, as they change four times a day. The address of a layer must change with its format:
 * an older app then finds no file and shows no forecast.
 */
export const FORECAST = "/v2/{layer}/{step}/{z}/{x}/{y}.bin";
/**
 * Finest zoom of these tiles. In the Alps, a sample is then about 13 km wide, and a cell of the
 * model about 10 km. Finer ones err as much.
 */
export const FORECAST_ZOOM = 3;
/**
 * Samples across a tile. Those of its sides are also in the next tiles, so that nothing shows
 * between two of them.
 */
export const SAMPLES = 257;

/** Depth from which the ground counts as under snow, in meters. */
export const SNOW_COVER = 0.05;

/**
 * What a byte can say: the most, in how many steps, which are the finest close to nothing when the
 * power is over 1.
 */
interface Scale {
  most: number;
  steps: number;
  power: number;
}

interface Layer {
  /** Hours that a step lasts. Steps are counted from 1970, in universal time. */
  hours: number;
  steps: number;
  value: Scale;
  /**
   * Without one, the value is the same at any altitude, and the line tells instead how far a place
   * is over the altitude of the sample.
   */
  gain?: Scale;
  /**
   * What it gains with each meter, when this is the same everywhere. The altitude is then the one
   * where it is 0, so it can go below.
   */
  lapse?: number;
  /**
   * Lowest altitude that a byte can say, then meters to the next one. Values are given at these
   * altitudes, so nothing is lost.
   */
  altitude: readonly [lowest: number, step: number];
  /** How far under and over the altitude of its samples a value follows its line, in meters. */
  reach: readonly [under: number, over: number];
}

/** How much warmer it gets with each meter of altitude, in degrees, in the standard atmosphere. */
export const LAPSE = -0.0065;
/** Meters that no ground is away from a sample, for a line that goes on. */
const ENDLESS = 100_000;
/** Steps of the layers of the air, which are worked out together. */
export const AIR = { hours: 3, steps: 32 };
/** What is the same at any altitude. */
const ANYWHERE = { altitude: [0, 1], reach: [0, 0] } as const;

const layers = {
  /** Depth in meters. */
  snow: {
    hours: 24,
    steps: 8,
    value: { most: 10, steps: 180, power: 2 },
    gain: { most: 0.01, steps: 127, power: 2 },
    altitude: [0, 32],
    // Nothing is known over the highest ground around, where its samples are.
    reach: [ENDLESS, 0],
  },
  /** Water that falls, in mm, with the altitude from which it falls as snow. */
  rain: {
    ...AIR,
    value: { most: 100, steps: 40, power: 2 },
    altitude: [-400, 200],
    reach: [0, 0],
  },
  /** Strongest gusts, in km/h. */
  gusts: {
    ...AIR,
    value: { most: 400, steps: 80, power: 1 },
    gain: { most: 0.4, steps: 40, power: 1 },
    altitude: [0, 128],
    reach: [0, 1000],
  },
  /** Share of the sky that clouds cover, in percent, at any altitude. */
  clouds: {
    ...AIR,
    value: { most: 100, steps: 100, power: 1 },
    ...ANYWHERE,
  },
  /** In degrees, by the altitude where it freezes. */
  temperature: {
    ...AIR,
    value: { most: 1, steps: 1, power: 1 },
    lapse: LAPSE,
    altitude: [-10_800, 80],
    reach: [ENDLESS, ENDLESS],
  },
  /**
   * Energy that storms can take from the air, in J for each square meter: the one that lifts a
   * kilogram of it, times the water that falls. Lightning follows this product: Romps and others,
   * 2014, https://doi.org/10.1126/science.1259100.
   */
  storms: {
    ...AIR,
    // More would not fit in the numbers of the graphics card.
    value: { most: 50_000, steps: 250, power: 4 },
    ...ANYWHERE,
  },
} satisfies Record<string, Layer>;
export type LayerName = keyof typeof layers;
export const LAYERS: Record<LayerName, Layer> = layers;
/**
 * Whole days that a layer tells, today being the first. Its forecast can already be a day old by
 * the end of the last one.
 */
export const daysOf = (layer: LayerName) => (LAYERS[layer].hours * LAYERS[layer].steps) / 24 - 1;
/** Hours after which a forecast is too old to say anything. We chose three days. */
const LASTS = 72;

const HOUR = 3600 * 1000;
/** Hours from 1970 to a time. */
export const hourOf = (time: number) => Math.floor(time / HOUR);
export const timeOf = (hour: number) => hour * HOUR;
/** Step of a layer that holds one of these hours. */
export const stepAt = (layer: LayerName, hour: number) => Math.floor(hour / LAYERS[layer].hours);

/** What a layer says of a place: a value at some altitude, and how much it gains with each meter. */
export interface Sample {
  value: number;
  gain: number;
  altitude: number;
}

/** What a byte stands for where nobody knows. */
const UNKNOWN = 255;
const write = (value: number, { most, steps, power }: Scale) =>
  Math.round(clamp(value / most) ** (1 / power) * steps);
const read = (byte: number, { most, steps, power }: Scale) => (byte / steps) ** power * most;

const PLANE = SAMPLES * SAMPLES;
/**
 * The hour when the forecast starts takes four bytes. The values come next, then the gains and the
 * altitudes.
 */
const HEAD = 4;
const SIZE = HEAD + 3 * PLANE;

/**
 * Keeps how each byte differs from what those before it and above it tell, or goes back. Files are
 * then lighter once compressed.
 */
const toChanges = (bytes: Uint8Array) => {
  for (let i = SIZE - 1; i > HEAD + SAMPLES; i--)
    bytes[i] -= bytes[i - 1] + bytes[i - SAMPLES] - bytes[i - SAMPLES - 1];
};
const fromChanges = (bytes: Uint8Array) => {
  for (let i = HEAD + SAMPLES + 1; i < SIZE; i++)
    bytes[i] += bytes[i - 1] + bytes[i - SAMPLES] - bytes[i - SAMPLES - 1];
};

/**
 * Writes a file, from the hour when the forecast starts and what each sample says, or `null` where
 * nobody knows.
 */
export function pack(layer: LayerName, start: number, at: (sample: number) => Sample | null) {
  const {
    value,
    gain,
    altitude: [lowest, step],
  } = LAYERS[layer];
  const bytes = new Uint8Array(SIZE);
  new DataView(bytes.buffer).setUint32(0, start);
  for (let i = 0; i < PLANE; i++) {
    const place = HEAD + i;
    const sample = at(i);
    if (!sample) {
      bytes[place] = UNKNOWN;
      continue;
    }
    const altitude = clamp(Math.round((sample.altitude - lowest) / step), 0, 255);
    bytes[place] = write(
      sample.value + (lowest + altitude * step - sample.altitude) * sample.gain,
      value,
    );
    if (gain) bytes[place + PLANE] = write(sample.gain, gain);
    // Where the altitude changes nothing, there is none to write.
    if (bytes[gain ? place + PLANE : place]) bytes[place + 2 * PLANE] = altitude;
  }
  toChanges(bytes);
  return bytes;
}

/** Opens a file that was compressed. */
export async function open(file: ReadableStream<Uint8Array<ArrayBuffer>>) {
  const bytes = new Uint8Array(
    await new Response(file.pipeThrough(new DecompressionStream("gzip"))).arrayBuffer(),
  );
  fromChanges(bytes);
  return bytes;
}

/** Hour when the forecast of a file starts. */
export const startOf = (bytes: Uint8Array) => new DataView(bytes.buffer).getUint32(0);

/** Whether what a file says still holds at an hour. */
export const isFresh = (bytes: Uint8Array, hour: number) => hour - startOf(bytes) < LASTS;

/**
 * Four numbers for each sample: the value that its line would give at the level of the sea, what it
 * gains with each meter, its value there, then 1 where all this is known and 0 elsewhere. All of
 * them can be read between two samples.
 */
export function numbersOf(layer: LayerName, bytes: Uint8Array) {
  const {
    value,
    gain,
    lapse,
    altitude: [lowest, step],
  } = LAYERS[layer];
  const numbers = new Float32Array(4 * PLANE);
  for (let i = 0; i < PLANE; i++) {
    const place = HEAD + i;
    if (bytes[place] === UNKNOWN) continue;
    const altitude = lowest + bytes[place + 2 * PLANE] * step;
    if (lapse) {
      numbers.set([-lapse * altitude, lapse, 0, 1], 4 * i);
      continue;
    }
    const here = read(bytes[place], value);
    const more = gain ? read(bytes[place + PLANE], gain) : Number(here > 0);
    numbers.set([(gain ? here : 0) - more * altitude, more, here, 1], 4 * i);
  }
  return numbers;
}

/**
 * What a layer says at a part of a tile, from 0 to 1 across and down, between its samples, as the
 * map works it out, or `null` where nobody knows. `over` tells how far the line is over nothing
 * there.
 */
export function valueIn(
  layer: LayerName,
  numbers: Float32Array,
  [across, down]: readonly [number, number],
  height: number,
) {
  const [column, row] = [across, down].map((part) =>
    Math.min(Math.floor(part * (SAMPLES - 1)), SAMPLES - 2),
  );
  const [right, below] = [across * (SAMPLES - 1) - column, down * (SAMPLES - 1) - row];
  const corners = [
    (1 - right) * (1 - below),
    right * (1 - below),
    (1 - right) * below,
    right * below,
  ];
  const [start, gain, here, known] = [0, 1, 2, 3].map((number) =>
    corners.reduce(
      (sum, share, i) =>
        sum + share * numbers[4 * ((row + (i >> 1)) * SAMPLES + column + (i % 2)) + number],
      0,
    ),
  );
  if (known < 0.5) return null;
  const [under, over] = LAYERS[layer].reach.map((meters) => Math.abs(gain) * meters);
  const line = start + gain * height;
  const value = clamp(line, here - under, here + over) / known;
  // Only a temperature goes below 0.
  return { value: LAYERS[layer].lapse ? value : Math.max(value, 0), over: line };
}
