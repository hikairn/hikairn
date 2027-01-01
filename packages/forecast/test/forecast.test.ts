import { createHash } from "node:crypto";
import { gzipSync } from "node:zlib";
import { beforeAll, describe, expect, it } from "vitest";
import { readField } from "../src/grib.ts";
import { closestTo, COLUMNS, PER_DEGREE, ROWS } from "../src/grid.ts";
import { Model, mostOf, speedOf, type Step } from "../src/model.ts";
import {
  FORECAST,
  FORECAST_ZOOM,
  hourOf,
  isFresh,
  type LayerName,
  LAYERS,
  numbersOf,
  open,
  pack,
  type Sample,
  SAMPLES,
  stepAt,
  valueIn,
} from "../src/tiles.ts";

const field = (value: (longitude: number, latitude: number) => number) =>
  new Float32Array(COLUMNS * ROWS).map((_, i) =>
    value((i % COLUMNS) / PER_DEGREE - 180, 90 - Math.floor(i / COLUMNS) / PER_DEGREE),
  );

/** A world where every cell is the same. */
const even = (value: number) => new Float32Array(COLUMNS * ROWS).fill(value);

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

  it("go from triangles to our grid, up to the poles and across the 180th meridian", () => {
    // One every half a degree, which is enough to tell them apart.
    const [across, down] = [720, 361];
    const all = Array.from({ length: across * down }, (_, i) => i);
    const latitudes = new Float32Array(all.map((i) => 90 - Math.floor(i / across) / 2));
    const longitudes = new Float32Array(all.map((i) => (i % across) / 2 - 179.9));
    const closest = closestTo(latitudes, longitudes);
    const at = (longitude: number, latitude: number) => {
      const column = Math.round((longitude + 180) * PER_DEGREE) % COLUMNS;
      const i = closest[Math.round((90 - latitude) * PER_DEGREE) * COLUMNS + column];
      return [+longitudes[i].toFixed(1), latitudes[i]];
    };
    expect(at(7, 46)).toEqual([7.1, 46]);
    expect(at(-180, 10)).toEqual([-179.9, 10]);
    expect(at(179.75, 10)).toEqual([179.6, 10]);
    expect(at(0, 90)[1]).toBe(90);
    expect(at(0, -90)[1]).toBe(-90);
    // It looks for millions of cells.
  }, 30_000);
});

const opened = (bytes: Uint8Array) => open(new Blob([new Uint8Array(gzipSync(bytes))]).stream());
/** What a file made of the same sample everywhere says at some altitude. */
const say = async (layer: LayerName, sample: Sample, altitude: number) =>
  valueIn(
    layer,
    numbersOf(layer, await opened(pack(layer, 0, () => sample))),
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
    file = await opened(pack("snow", start, sample));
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
        "address": "/v2/{layer}/{step}/{z}/{x}/{y}.bin",
        "clouds": "0880bb6c",
        "gusts": "554149f7",
        "rain": "809f5000",
        "snow": "b99b5f47",
        "storms": "1f15c3e7",
        "temperature": "ebcfc1d5",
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
   * the sea. From 1000 m on, there are 10 cm more each 100 m.
   */
  const altitudeAt = (longitude: number) =>
    longitude < 10 ? 1500 + 1000 * Math.sin((longitude / 0.8) * 2 * Math.PI) : 200;
  let model: Model;
  let day: Step;
  beforeAll(() => {
    model = new Model(
      field(altitudeAt),
      field((longitude) => (longitude > -60 && longitude < 20 ? 0.8 : 0)),
      even(3000),
    );
    day = model.snowOf(
      field((longitude, latitude) =>
        latitude > 70
          ? 40
          : longitude < 10
            ? Math.max(altitudeAt(longitude) - 1000, 0) * 0.001
            : 0.1,
      ),
    );
  });
  /** As the map works it out. */
  const at = async (longitude: number, latitude: number, height: number) => {
    const snow = model.at(day, longitude, latitude);
    return snow && (await say("snow", snow, height)).value;
  };
  const summit = 0.2;

  it("gets deeper higher up, as far as the highest ground around", async () => {
    expect(await at(summit, 45, 2500)).toBeCloseTo(1.5, 1);
    expect(await at(summit, 45, 4000)).toBe(await at(summit, 45, 2500));
    // In the valley beside it too.
    expect(Math.abs((await at(0.6, 45, 2500))! - 1.5)).toBeLessThan(0.1);
    expect((await at(summit, 45, 1500))!).toBeLessThan((await at(summit, 45, 2000))!);
  });

  it("goes away lower down, and is not in a valley where the model has none", async () => {
    expect(await at(summit, 45, 0)).toBe(0);
    for (const height of [300, 500]) expect(await at(0.6, 45, height)).toBeLessThan(0.05);
  });

  it("is that of the model on a plain", async () => {
    for (const height of [0, 3000]) expect(await at(15, 45, height)).toBeCloseTo(0.1, 2);
  });

  it("goes on up to the shore, and is unknown at sea and on glaciers", async () => {
    expect(await at(20.2, 45, 0)).toBeCloseTo(0.1, 2);
    expect(await at(40, 45, 0)).toBeNull();
    expect(await at(0, 80, 0)).toBeNull();
  });

  it("covers a share of the land that can be checked", () => {
    expect(model.shareUnder(day)).toBeCloseTo(0.7, 1);
  });
});

describe("the gusts at the altitude of a place", () => {
  const model = new Model(
    field(() => 1500),
    field((longitude) => Number(longitude < 0)),
    even(2500),
  );
  /** 10 m/s on the ground of the model, and wind of 20 m/s in the air over it. */
  const gusts = model.gustsOf(even(10), even(20));
  const at = async (longitude: number, height: number) =>
    (await say("gusts", model.at(gusts, longitude, 45)!, height)).value;

  it("are those of the model on its ground and lower down", async () => {
    for (const height of [0, 1500]) expect(await at(-50, height)).toBeCloseTo(36, -1);
  });

  it("grow up to those of the free air, and no more over it", async () => {
    expect(await at(-50, 2500)).toBeCloseTo(20 * 1.6 * 3.6, -1);
    expect(await at(-50, 2000)).toBeCloseTo((36 + 115) / 2, -1);
    expect(await at(-50, 6000)).toBeCloseTo(await at(-50, 2700), 5);
  });

  it("never get weaker higher up, and do not change at sea", async () => {
    expect(model.at(model.gustsOf(even(10), even(1)), -50, 45)!.gain).toBe(0);
    expect(await at(50, 4000)).toBeCloseTo(36, -1);
  });
});

describe("the rain", () => {
  const model = new Model(even(1000), even(1), even(2000));
  const rain = (water: number, temperature: number) =>
    model.at(model.rainOf(even(water), even(temperature)), 8, 46)!;

  it("falls as much at any altitude, and as snow where it is under a degree", async () => {
    for (const height of [0, 1500, 2700, 4000]) {
      const { value, over } = await say("rain", rain(4, 11), height);
      expect(value).toBeCloseTo(4, 0);
      expect(over > 0).toBe(height > 1000 + 10 / 0.0065);
    }
    expect((await say("rain", rain(4, -10), 0)).over).toBeGreaterThan(200);
  });

  it("does not count when the model lets next to nothing fall", async () => {
    expect((await say("rain", rain(0.2, 11), 1000)).value).toBe(0);
  });
});

describe("the temperature", () => {
  const model = new Model(even(1000), even(1), even(2000));
  const warmth = async (degrees: number, height: number) => {
    const sample = model.at(model.temperatureOf(even(degrees)), 8, 46)!;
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

describe("the storms", () => {
  const model = new Model(even(1000), even(1), even(2000));
  const risk = async (energy: number, water: number) =>
    (await say("storms", model.at(model.stormsOf(even(energy), even(water)), 8, 46)!, 2000)).value;

  it("need energy in the air and rain", async () => {
    expect(await risk(2000, 0)).toBe(0);
    expect(await risk(0, 10)).toBe(0);
    expect(Math.abs((await risk(1000, 5)) / 5000 - 1)).toBeLessThan(0.05);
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
