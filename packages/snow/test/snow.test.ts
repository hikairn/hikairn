import { gzipSync } from "node:zlib";
import { beforeAll, describe, expect, it } from "vitest";
import { readField } from "../src/grib.ts";
import { COLUMNS, type Day, deepest, depthOf, Model, PER_DEGREE, ROWS } from "../src/model.ts";
import { dayNumber, DAYS, depthAt, depthIn, isFresh, LEFT, open, pack, type Sample, SAMPLES, snowOn } from "../src/tiles.ts";

const field = (value: (longitude: number, latitude: number) => number) =>
  new Float32Array(COLUMNS * ROWS).map((_, i) => value((i % COLUMNS) / PER_DEGREE - 180, 90 - Math.floor(i / COLUMNS) / PER_DEGREE));

describe("the files of the model", () => {
  /** A file with a single field, as ecCodes writes it. */
  function write(west: number, packing: number) {
    const sections = [[1, 21], [3, 72], [4, 34], [5, 12], [6, 6], [7, 5 + 4 * COLUMNS * ROWS]];
    const file = new Uint8Array(16 + sections.reduce((sum, [, length]) => sum + length, 0) + 4);
    const view = new DataView(file.buffer);
    let at = 16;
    for (const [section, length] of sections) {
      view.setUint32(at, length);
      view.setUint8(at + 4, section);
      if (section === 3) for (const [place, value] of [[30, COLUMNS], [34, ROWS], [46, 90e6], [50, west * 1e6]]) view.setUint32(at + place, value);
      if (section === 5) view.setUint16(at + 9, packing);
      if (section === 7) for (let i = 0; i < COLUMNS * ROWS; i++) view.setFloat32(at + 5 + 4 * i, i / 8);
      at += length;
    }
    return file;
  }

  it("are read number by number", () => {
    const numbers = readField(write(180, 4));
    expect(numbers.length).toBe(COLUMNS * ROWS);
    expect([numbers[0], numbers[1], numbers[80_000]]).toEqual([0, 0.125, 10_000]);
  });

  it("are refused when they are packed or on another grid", () => {
    expect(() => readField(write(180, 42))).toThrow("packed");
    expect(() => readField(write(0, 4))).toThrow("grid");
  });
});

describe("the files of the site", () => {
  const first = dayNumber("2026-12-30");
  const sample = (i: number, day: number): Sample | null =>
    (i % SAMPLES === 0 ? null : { depth: day / 10, gain: i % 2 ? 0.001 : 0, altitude: 10 * Math.floor(i / SAMPLES) });
  let file: Uint8Array;
  beforeAll(async () => { file = await open(new Blob([new Uint8Array(gzipSync(pack(first, sample)))]).stream()); });

  it("give each day back, and what nobody knows as such", () => {
    for (const day of [0, 3, DAYS - 1]) {
      const numbers = snowOn(file, first + day)!;
      for (const place of [1, 2, 40_001, 40_002, SAMPLES * SAMPLES - 1]) {
        const { depth, gain, altitude } = sample(place, day)!;
        const found = numbers.subarray(4 * place, 4 * place + 4);
        for (const above of [0, 1000]) expect(depthAt(found, altitude + above)).toBeCloseTo(depth + above * gain, 1);
      }
      expect(depthAt(numbers.subarray(0, 4), 1000)).toBeNull();
    }
  });

  it("say nothing of the days that they do not hold", () => {
    expect(snowOn(file, first - 1)).toBeNull();
    expect(snowOn(file, first + DAYS)).toBeNull();
  });

  it("are too old after three days", () => {
    expect([0, 2, 3, 30].map((days) => isFresh(file, first + days))).toEqual([true, true, false, false]);
  });
});

describe("the snow at the altitude of a place", () => {
  /** Ridges every 0.8 degree and valleys, from 500 to 2500 m in the west, a plain in the east, then the sea. From 1000 m on, there are 10 cm more each 100 m. */
  const altitudeAt = (longitude: number) => (longitude < 10 ? 1500 + 1000 * Math.sin((longitude / 0.8) * 2 * Math.PI) : 200);
  let model: Model;
  let day: Day;
  beforeAll(() => {
    model = new Model(field(altitudeAt), field((longitude) => Number(longitude > -60 && longitude < 20)));
    const water = field((longitude, latitude) => (latitude > 70 ? 10 : longitude < 10 ? Math.max(altitudeAt(longitude) - 1000, 0) * 0.0003 : 0.03));
    day = model.snowOf(depthOf(water, field(() => 300)));
  });
  /** As the map works it out. */
  const at = (longitude: number, latitude: number, height: number) => {
    const snow = model.at(day, longitude, latitude);
    return snow && depthAt([snow.depth - snow.gain * snow.altitude, snow.gain, Math.min(snow.depth, LEFT), 1], height);
  };
  const summit = 0.2;

  it("gets deeper higher up", () => {
    expect(at(summit, 45, 2500)).toBeCloseTo(1.5, 1);
    expect(at(summit, 45, 3000)! - at(summit, 45, 2500)!).toBeGreaterThan(0.3);
    expect(at(summit, 45, 1500)!).toBeLessThan(at(summit, 45, 2000)!);
  });

  it("never goes away where the model has some", () => {
    expect(at(summit, 45, 0)).toBeCloseTo(LEFT, 5);
  });

  it("is that of the model on a plain", () => {
    for (const height of [0, 3000]) expect(at(15, 45, height)).toBeCloseTo(0.1, 5);
  });

  it("goes on up to the shore, and is unknown at sea and on glaciers", () => {
    expect(at(20.2, 45, 0)).toBeCloseTo(0.1, 2);
    expect(at(40, 45, 0)).toBeNull();
    expect(at(0, 80, 0)).toBeNull();
  });

  it("is the deepest of the start and of the end of a day", () => {
    expect([...deepest(new Float32Array([1, 0, NaN]), new Float32Array([0, 2, 1]))]).toEqual([1, 2, NaN]);
  });

  it("covers a share of the land that can be checked", () => {
    expect(model.shareUnder(day)).toBeCloseTo(0.7, 1);
  });
});

describe("the depth at a place", () => {
  it("goes from a sample to the next, and is unknown where most of what is around is", () => {
    const numbers = new Float32Array(4 * SAMPLES * SAMPLES);
    for (let sample = 0; sample < SAMPLES * SAMPLES; sample++) {
      const column = sample % SAMPLES;
      if (column < SAMPLES / 2) numbers.set([column / SAMPLES, 0.001, 0, 1], 4 * sample);
    }
    expect(depthIn(numbers, [10.5 / (SAMPLES - 1), 0.3], 0)).toBeCloseTo(10.5 / SAMPLES);
    expect(depthIn(numbers, [0, 1], 1000)).toBeCloseTo(1);
    expect(depthIn(numbers, [1, 1], 1000)).toBeNull();
  });
});
