import { LAPSE, type Sample, SNOW_COVER } from "./tiles.ts";
import { type Blends, COUNTED, type Triangles } from "./triangles.ts";

/**
 * Depth of snow from which a triangle is a glacier, in meters. The model gives 40 m to most of
 * them.
 */
const GLACIER = 10;
/** Share of land from which a triangle tells about the snow. */
const LAND = 0.5;
/**
 * How far around a triangle the snow tells how it changes with the altitude, in meters. Against 127
 * stations of the Swiss Alps, 30 km and 60 km do as well.
 */
const AROUND = 40_000;
/**
 * Strongest gust for a mean wind over land. Published values go from 1.52 on a coast to 1.66
 * inland, for ten minutes: Harper, Kepert and Ginger, for the World Meteorological Organization.
 */
const GUSTY = 1.6;
/** Km/h in a meter for each second. */
const KMH = 3.6;
/**
 * Less water than this in a step is none, in mm: the model lets a little fall over wide places that
 * stay dry.
 */
const DRY = 0.25;
/**
 * Temperature under which snow falls rather than rain, in degrees: Jennings and others, 2018,
 * https://doi.org/10.1038/s41467-018-03629-7.
 */
const SNOWS = 1;

type Field = Float32Array<ArrayBuffer>;

function each(length: number, value: (i: number) => number): Field {
  const field = new Float32Array(length);
  for (let i = 0; i < length; i++) field[i] = value(i);
  return field;
}

/** The most of some times. */
export const mostOf = (...fields: Field[]) =>
  each(fields[0].length, (i) => Math.max(...fields.map((field) => field[i])));

/** How fast the wind blows, from its parts to the east and to the north, in m/s. */
export const speedOf = (east: Field, north: Field) =>
  each(east.length, (i) => Math.hypot(east[i], north[i]));

/**
 * The straight line closest to some points: the middle that it goes through, and how much it rises.
 * It rises less as the points are further from it, down to nothing when they follow none.
 */
export function lineThrough(points: (readonly [x: number, y: number])[]) {
  const meanOf = (value: (point: readonly [number, number]) => number) =>
    points.reduce((sum, point) => sum + value(point), 0) / points.length;
  const middle = [meanOf(([x]) => x), meanOf(([, y]) => y)] as const;
  const [wide, high, both] = [
    meanOf(([x]) => (x - middle[0]) ** 2),
    meanOf(([, y]) => (y - middle[1]) ** 2),
    meanOf(([x, y]) => (x - middle[0]) * (y - middle[1])),
  ];
  // Share of how `y` changes that `x` explains.
  const explained = both ** 2 / (wide * high);
  return { middle, rise: wide && high ? (both / wide) * explained : 0 };
}

/**
 * What a layer says of each triangle for a step: a value, what it gains with each meter, and the
 * altitude where this holds.
 */
export interface Step {
  values: Field;
  gains: Field;
  altitudes: Field;
}

/** Works out how the forecast changes with the altitude around each triangle. */
export class Model {
  private triangles: Triangles;
  /** In meters, then the height where the wind is that of the free air. */
  private height: Field;
  private free: Field;
  /** Share of each triangle that is land. */
  private land: Field;

  constructor(triangles: Triangles, about: { height: Field; free: Field; land: Field }) {
    this.triangles = triangles;
    this.height = about.height;
    this.free = about.free;
    this.land = about.land;
  }

  /** Whether the snow of a triangle counts, for what is around it as for the map. */
  hasSnow = (triangle: number) => this.land[triangle] >= LAND;

  /**
   * The snow of a day, from its depth. It follows the line of the triangles around, up to the
   * highest of them, as nothing is known over it. It never gets thinner higher up.
   */
  snowOf(depths: Field): Step {
    const values = new Float32Array(depths.length).fill(NaN);
    const [gains, altitudes] = [new Float32Array(values.length), new Float32Array(values.length)];
    this.triangles.eachAround(
      AROUND,
      (i) => this.hasSnow(i) && depths[i] < GLACIER,
      (i, around) => {
        const line = lineThrough(around.map((other) => [this.height[other], depths[other]]));
        gains[i] = Math.max(line.rise, 0);
        altitudes[i] = Math.max(...around.map((other) => this.height[other]));
        values[i] = line.middle[1] + gains[i] * (altitudes[i] - line.middle[0]);
      },
    );
    return { values, gains, altitudes };
  }

  /**
   * The strongest gusts of a step, in km/h, from those of the model on its own ground and from the
   * wind of the free air over it, both in m/s. Summits stand in that air, which the ground of the
   * model never reaches, as it is smooth. The gain is never below 0.
   */
  gustsOf(gusts: Field, wind: Field): Step {
    return {
      values: each(gusts.length, (i) => gusts[i] * KMH),
      gains: each(gusts.length, (i) =>
        this.land[i]
          ? (Math.max(wind[i] * GUSTY - gusts[i], 0) * KMH) / (this.free[i] - this.height[i])
          : 0,
      ),
      altitudes: this.height,
    };
  }

  /**
   * The water that falls in a step, in mm, and the altitude from which it is snow, from the
   * temperature of the triangles in degrees.
   */
  rainOf(water: Field, temperatures: Field): Step {
    return {
      values: each(water.length, (i) => (water[i] < DRY ? 0 : water[i])),
      gains: new Float32Array(water.length),
      altitudes: each(water.length, (i) => this.height[i] - (temperatures[i] - SNOWS) / LAPSE),
    };
  }

  /** The altitude where it freezes, from the temperature of the triangles in degrees. */
  temperatureOf(temperatures: Field): Step {
    return {
      values: new Float32Array(temperatures.length).fill(1),
      gains: new Float32Array(temperatures.length),
      altitudes: each(temperatures.length, (i) => this.height[i] - temperatures[i] / LAPSE),
    };
  }

  /** What storms can take from the air, from its energy in J/kg and the water that falls, in mm. */
  stormsOf(energy: Field, water: Field): Step {
    const none = new Float32Array(water.length);
    return {
      values: each(water.length, (i) => Math.max(energy[i], 0) * (water[i] < DRY ? 0 : water[i])),
      gains: none,
      altitudes: none,
    };
  }

  /** The clouds of a step, in percent of the sky, from those at its start and at its end. */
  cloudsOf(before: Field, after: Field): Step {
    const none = new Float32Array(before.length);
    return {
      values: each(before.length, (i) => (before[i] + after[i]) / 2),
      gains: none,
      altitudes: none,
    };
  }

  /** Share of the land that has snow. */
  shareUnder({ values, gains, altitudes }: Step) {
    const own = (i: number) => values[i] - gains[i] * (altitudes[i] - this.height[i]);
    const land = [...this.land.keys()].filter(this.hasSnow);
    return land.filter((i) => !(own(i) < SNOW_COVER)).length / land.length;
  }
}

/** What a step says of a place between some triangles, or `null` when most of them are not known. */
export function sampleOf(
  { values, gains, altitudes }: Step,
  blends: Blends,
  place: number,
): Sample | null {
  let [known, value, gain, altitude, lost] = [0, 0, 0, 0, 0];
  // This runs a hundred million times, so it makes no list.
  for (let k = COUNTED * place; k < COUNTED * (place + 1); k++) {
    const [i, share] = [blends.triangles[k], blends.shares[k]];
    if (i < 0 || Number.isNaN(values[i])) continue;
    known += share;
    value += share * values[i];
    gain += share * gains[i];
    altitude += share * altitudes[i];
    lost += share * gains[i] * altitudes[i];
  }
  if (known < 0.5) return null;
  // The mean of their lines, at their mean altitude.
  altitude /= known;
  return {
    value: Math.max((value - lost + gain * altitude) / known, 0),
    gain: gain / known,
    altitude,
  };
}
