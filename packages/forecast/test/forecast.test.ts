import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { load } from "libwebp-simd";
import sharp from "sharp";
import { beforeAll, describe, expect, it } from "vitest";
import { readField } from "../src/grib.ts";
import {
  lineThrough,
  Model,
  mostOf,
  sampleOf,
  speedOf,
  type Step,
  waterBetween,
} from "../src/model.ts";
import {
  FORECAST,
  FORECAST_ZOOM,
  hourOf,
  isFresh,
  type LayerName,
  LAYERS,
  numbersOf,
  pack,
  PICTURE,
  type Sample,
  SAMPLES,
  stepAt,
  valueIn,
} from "../src/tiles.ts";
import { type Blends, Triangles } from "../src/triangles.ts";

/** Triangles every 0.1 degree, in a band from the west to the east. */
const [WEST, EAST, SOUTH, NORTH] = [-4, 24, 44.5, 45.5];
const places = Array.from({ length: (EAST - WEST) * 10 }, (_, x) =>
  Array.from({ length: (NORTH - SOUTH) * 10 }, (_, y) => [WEST + x / 10, SOUTH + y / 10] as const),
).flat();
const triangles = new Triangles(
  new Float32Array(places.map(([, latitude]) => latitude)),
  new Float32Array(places.map(([longitude]) => longitude)),
);
const field = (value: (longitude: number) => number) =>
  new Float32Array(places.map(([longitude]) => value(longitude)));
/** The same everywhere. */
const even = (value: number) => field(() => value);
/** The triangles that count at the first place, and how much. */
const countedAt = ({ triangles, shares }: Blends) =>
  [...triangles].flatMap((triangle, i) => (triangle < 0 ? [] : [[triangle, shares[i]] as const]));
/** What a step says of a place in the middle of the band. */
const sampleAt = (step: Step, longitude: number, among?: (triangle: number) => boolean) =>
  sampleOf(
    step,
    triangles.blend(1, () => [longitude, 45], among),
    0,
  );

describe("the files of the model", () => {
  /** A file with a single field of some numbers, as ecCodes writes it. */
  function write(numbers: number[], packing = 4) {
    const sections = [
      [1, 21],
      [3, 35],
      [4, 34],
      [5, 12],
      [6, 6],
      [7, 5 + 4 * numbers.length],
    ];
    const file = new Uint8Array(16 + sections.reduce((sum, [, length]) => sum + length, 0) + 4);
    const view = new DataView(file.buffer);
    let at = 16;
    for (const [section, length] of sections) {
      view.setUint32(at, length);
      view.setUint8(at + 4, section);
      if (section === 3) view.setUint32(at + 6, numbers.length);
      if (section === 5) view.setUint16(at + 9, packing);
      if (section === 7) numbers.forEach((number, i) => view.setFloat32(at + 5 + 4 * i, number));
      at += length;
    }
    return file;
  }

  it("are read number by number, unless they are packed", () => {
    expect([...readField(write([0, 0.125, 10_000]))]).toEqual([0, 0.125, 10_000]);
    expect(() => readField(write([1], 42))).toThrow("packed");
  });
});

describe("the triangles of the model", () => {
  const at = (longitude: number, latitude: number, all = triangles) =>
    countedAt(all.blend(1, () => [longitude, latitude]));

  it("count more as they are closer, and make 1 together", () => {
    const counted = at(7.02, 45.01);
    expect(counted).toHaveLength(3);
    expect(counted.reduce((sum, [, share]) => sum + share, 0)).toBeCloseTo(1);
    const [closest, share] = counted[0];
    expect(places[closest].map((part) => +part.toFixed(1))).toEqual([7, 45]);
    expect(share).toBeGreaterThan(0.5);
  });

  it("are found across the 180th meridian and close to the poles, and nowhere else", () => {
    const around = (longitudes: number[], latitude: number) =>
      new Triangles(new Float32Array(4).fill(latitude), new Float32Array(longitudes));
    expect(at(180, 10, around([179.9, -179.9, 179.8, -179.8], 10))).toHaveLength(3);
    expect(at(0, 85, around([2, -2, 3, -3], 85))).toHaveLength(3);
    expect(at(100, 45)).toHaveLength(0);
  });

  it("know those around them", () => {
    const [middle] = triangles.blend(1, () => [7, 45]).triangles;
    const around = triangles.aroundOf(middle);
    expect(around).toContain(middle);
    // They are 8 km from each other across, and 11 km down.
    expect(around).toHaveLength(57);
  });

  it("count on an island where there are not three", () => {
    const island = new Triangles(new Float32Array([10, 10.1]), new Float32Array([5, 5]));
    const counted = countedAt(island.blend(1, () => [5, 10.02]));
    expect(counted.map(([triangle]) => triangle)).toEqual([0, 1]);
    expect(counted.reduce((sum, [, share]) => sum + share, 0)).toBeCloseTo(1);
  });
});

describe("the line through some points", () => {
  it("follows them as far as they follow one", () => {
    const along = lineThrough([
      [0, 1],
      [10, 2],
      [20, 3],
    ]);
    expect(along.middle).toEqual([10, 2]);
    expect(along.rise).toBeCloseTo(0.1);
    expect(
      lineThrough([
        [0, 1],
        [10, 9],
        [20, 1],
      ]).rise,
    ).toBeCloseTo(0);
    expect(
      lineThrough([
        [5, 1],
        [5, 9],
      ]).rise,
    ).toBe(0);
  });
});

/** What a file made of the same sample everywhere says at some altitude. */
const say = async (layer: LayerName, sample: Sample, altitude: number) =>
  valueIn(
    layer,
    numbersOf(
      layer,
      pack(layer, 0, () => sample),
    ),
    [0.5, 0.5],
    altitude,
  )!;

describe("the files of the site", () => {
  const start = hourOf(Date.parse("2026-12-30T12:00Z"));
  const sample = (i: number): Sample | null =>
    i % SAMPLES === 0
      ? null
      : { value: (i % 40) / 10, gain: i % 2 ? 0.001 : 0, altitude: 10 * Math.floor(i / SAMPLES) };
  const place = (i: number) =>
    [(i % SAMPLES) / (SAMPLES - 1), Math.floor(i / SAMPLES) / (SAMPLES - 1)] as const;
  let file: Uint8Array;
  beforeAll(async () => {
    file = pack("snow", start, sample);
  });

  it("give each sample back, and what nobody knows as such", () => {
    const numbers = numbersOf("snow", file);
    for (const i of [11, 12, 40_011, 40_012, SAMPLES * SAMPLES - 1]) {
      const { value, gain, altitude } = sample(i)!;
      const at = (height: number) => valueIn("snow", numbers, place(i), height)!.value;
      expect(at(altitude)).toBeCloseTo(value, 1);
      // It goes along its line lower down, and no further higher up.
      expect(at(altitude - 500)).toBeCloseTo(Math.max(value - 500 * gain, 0), 1);
      expect(at(altitude + 1000)).toBe(at(altitude));
    }
    expect(valueIn("snow", numbers, [0, 0.5], 1000)).toBeNull();
  });

  it("come out of a picture as they went in", async () => {
    const wasm = fileURLToPath(import.meta.resolve("libwebp-simd/decoder.wasm"));
    const decode = await load(readFileSync(wasm));
    const picture = await sharp(file, { raw: PICTURE }).webp({ lossless: true }).toBuffer();
    expect(Buffer.from(decode(new Uint8Array(picture)).data).equals(file)).toBe(true);
  });

  it("are too old after some time", () => {
    expect([0, 71, 72].map((hours) => isFresh(file, start + hours))).toEqual([true, true, false]);
  });

  it("keep their format as long as their address, for the site that is online to read them", () => {
    // What is written, then how it is read.
    const formatOf = (layer: LayerName) => {
      return createHash("sha256")
        .update(pack(layer, start, sample))
        .update(JSON.stringify(LAYERS[layer]))
        .digest("hex")
        .slice(0, 8);
    };
    const formats = (Object.keys(LAYERS) as LayerName[]).map((layer) => [layer, formatOf(layer)]);
    expect({ address: FORECAST, ...Object.fromEntries(formats) }).toMatchInlineSnapshot(`
      {
        "address": "/v2/{layer}/{step}/{z}/{x}/{y}.webp",
        "clouds": "68d4d5f4",
        "gusts": "84db67df",
        "rain": "7979a27c",
        "snow": "8fda5e42",
        "storms": "fa4520bf",
        "temperature": "a48583e2",
      }
    `);
  });

  it("are few enough for a site of Cloudflare", () => {
    const tiles = (4 ** (FORECAST_ZOOM + 1) - 1) / 3;
    const steps = Object.values(LAYERS).reduce((sum, layer) => sum + layer.steps, 0);
    expect(tiles * steps).toBeLessThan(20_000);
  });

  it("are counted from 1970, in steps of a day or of three hours", async () => {
    const at = (layer: LayerName, time: string) =>
      stepAt(layer, hourOf(Date.parse(`2026-12-30T${time}Z`))) * LAYERS[layer].hours;
    expect(at("snow", "14:59")).toBe(start - 12);
    expect(at("gusts", "14:59")).toBe(start);
    expect(at("gusts", "15:00")).toBe(start + 3);
  });
});

describe("the snow at the altitude of a place", () => {
  /**
   * Ridges every 0.8 degree and valleys, from 500 to 2500 m in the west, a plain in the east, then
   * glaciers and the sea. There are 10 cm more each 100 m.
   */
  const altitudeAt = (longitude: number) =>
    longitude < 10 ? 1500 + 1000 * Math.sin((longitude / 0.8) * 2 * Math.PI) : 200;
  const model = new Model(triangles, {
    height: field(altitudeAt),
    free: even(3000),
    land: field((longitude) => (longitude < 20 ? 0.8 : 0)),
  });
  const day = model.snowOf(
    field((longitude) =>
      longitude < 10 ? (altitudeAt(longitude) - 500) * 0.001 : longitude < 15 ? 0.1 : 40,
    ),
  );
  /** As the map works it out. */
  const at = async (longitude: number, height: number) => {
    const snow = sampleAt(day, longitude, model.hasSnow);
    return snow && (await say("snow", snow, height)).value;
  };
  const [summit, valley] = [0.2, 0.6];

  it("follows its line, from nothing as far as the highest ground around", async () => {
    for (const place of [summit, valley]) {
      expect(await at(place, 300)).toBeLessThan(0.05);
      expect(Math.abs((await at(place, 1500))! - 1)).toBeLessThan(0.1);
      expect(Math.abs((await at(place, 2500))! - 2)).toBeLessThan(0.1);
      expect(await at(place, 4000)).toBe(await at(place, 2500));
    }
  });

  it("is that of the model on a plain", async () => {
    for (const height of [0, 3000]) expect(await at(12.5, height)).toBeCloseTo(0.1, 2);
  });

  it("is unknown on glaciers, and goes on up to a shore", async () => {
    expect(await at(17, 0)).toBeNull();
    expect(sampleAt(day, 22, model.hasSnow)).toBeNull();
    expect(countedAt(triangles.blend(1, () => [20.1, 45], model.hasSnow))).toHaveLength(3);
  });

  it("covers a share of the land that can be checked", () => {
    expect(model.shareUnder(day)).toBeGreaterThan(0.8);
  });
});

describe("the gusts at the altitude of a place", () => {
  const model = new Model(triangles, {
    height: even(1500),
    free: even(2500),
    land: field((longitude) => Number(longitude < 10)),
  });
  /** 10 m/s on the ground of the model, and wind of 20 m/s in the air over it. */
  const gusts = model.gustsOf(even(10), even(20));
  const at = async (longitude: number, height: number) =>
    (await say("gusts", sampleAt(gusts, longitude)!, height)).value;

  it("are those of the model on its ground and lower down", async () => {
    for (const height of [0, 1500]) expect(await at(5, height)).toBeCloseTo(36, -1);
  });

  it("grow up to those of the free air, and no more over it", async () => {
    expect(await at(5, 2500)).toBeCloseTo(20 * 1.6 * 3.6, -1);
    expect(await at(5, 2000)).toBeCloseTo((36 + 115) / 2, -1);
    expect(await at(5, 6000)).toBeCloseTo(await at(5, 2700), 5);
  });

  it("never pass those of the free air where it is close", async () => {
    const low = new Model(triangles, { height: even(1500), free: even(2200), land: even(1) });
    const sample = sampleAt(low.gustsOf(even(10), even(20)), 5)!;
    expect((await say("gusts", sample, 4000)).value).toBeCloseTo(20 * 1.6 * 3.6, -1);
  });

  it("never get weaker higher up, and do not change at sea", async () => {
    expect(sampleAt(model.gustsOf(even(10), even(1)), 5)!.gain).toBe(0);
    expect(await at(15, 4000)).toBeCloseTo(36, -1);
  });
});

describe("the rain", () => {
  const model = new Model(triangles, { height: even(1000), free: even(2000), land: even(1) });
  const rain = (water: number, temperature: number) =>
    sampleAt(model.rainOf(even(water), even(temperature)), 8)!;

  it("falls as much at any altitude, and as snow where it is under a degree", async () => {
    for (const height of [0, 1500, 2700, 4000]) {
      const { value, over } = await say("rain", rain(4, 11), height);
      expect(value).toBeCloseTo(4, 0);
      expect(over > 0).toBe(height > 1000 + 10 / 0.0065);
    }
    expect((await say("rain", rain(4, -10), 0)).over).toBeGreaterThan(200);
  });

  it("is what fell between two times, unless it is next to nothing", () => {
    const [before, after] = [new Float32Array([1, 1]), new Float32Array([5, 1.2])];
    expect([...waterBetween(before, after)]).toEqual([4, 0]);
  });
});

describe("the temperature", () => {
  const model = new Model(triangles, { height: even(1000), free: even(2000), land: even(1) });
  const warmth = async (degrees: number, height: number) => {
    const sample = sampleAt(model.temperatureOf(even(degrees)), 8)!;
    return (await say("temperature", sample, height)).value;
  };

  it("falls with the altitude, below zero too", async () => {
    // As precise as what the files hold.
    const near = (value: number, wanted: number) =>
      expect(Math.abs(value - wanted)).toBeLessThan(0.3);
    near(await warmth(10, 1000), 10);
    near(await warmth(10, 3000), -3);
    near(await warmth(-40, 1000), -40);
    near(await warmth(45, 1000), 45);
  });
});

describe("what the model gives", () => {
  it("is put together from several fields", () => {
    const [one, other] = [new Float32Array([3, -3]), new Float32Array([4, 0])];
    expect(speedOf(one, other)).toEqual(new Float32Array([5, 3]));
    expect(mostOf(one, other)).toEqual(new Float32Array([4, 0]));
  });
});

describe("what a layer says between samples", () => {
  it("goes from one to the next, and is unknown where most of what is around is", () => {
    const numbers = new Float32Array(4 * SAMPLES * SAMPLES);
    for (let sample = 0; sample < SAMPLES * SAMPLES; sample++) {
      const column = sample % SAMPLES;
      if (column < SAMPLES / 2) numbers.set([column / SAMPLES, 0.001, -10, 1], 4 * sample);
    }
    expect(valueIn("temperature", numbers, [10.5 / (SAMPLES - 1), 0.3], 0)!.value).toBeCloseTo(
      10.5 / SAMPLES,
    );
    expect(valueIn("temperature", numbers, [0, 1], 1000)!.value).toBeCloseTo(1);
    expect(valueIn("temperature", numbers, [1, 1], 1000)).toBeNull();
  });
});
