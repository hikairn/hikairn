import { EARTH_CIRCUMFERENCE, mix, modulo, radians } from "@hikairn/engine";
import { LAPSE, LAYERS, type Sample, SNOW_COVER } from "./tiles.ts";

/** Cells of the model across the world and from a pole to the other, both included. */
export const [COLUMNS, ROWS] = [3600, 1801];
/** Cells in a degree. The first one is at 180 degrees west, on the north pole. */
export const PER_DEGREE = 10;

/**
 * Water in the snow from which nothing is known, in meters: the model gives 10 m to every glacier,
 * and its grid spreads some of it beside them.
 */
const GLACIER = 3;
/** Water weighs this much for each cubic meter, in kilograms. */
const WATER = 1000;
/**
 * How far around a cell the snow tells how it changes with the altitude: the standard deviation of
 * its weight, in meters, then how many of them count.
 */
const [AROUND, COUNTED] = [20_000, 2];
/** Share of land from which the model works out the snow of a cell. */
const LAND = 0.5;
/** Meters across a cell, from north to south. */
const CELL = EARTH_CIRCUMFERENCE / 360 / PER_DEGREE;
/** Altitudes that differ by less than this, as a standard deviation in meters, tell nothing. */
const FLAT = 100;
/** Closest to a pole that cells get narrower, in degrees. */
const NARROWEST = 80;

/** How far over its ground the wind of the free air is read, in meters. */
const REACH = LAYERS.gusts.reach[1];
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

/** Weights of the cells around one, from the first to the last, when a cell is so many meters wide. */
function weightsFor(cell: number) {
  const reach = Math.ceil((COUNTED * AROUND) / cell);
  return Array.from({ length: 2 * reach + 1 }, (_, i) =>
    Math.exp(-0.5 * (((i - reach) * cell) / AROUND) ** 2),
  );
}

/** The highest value of what is as far around each cell. */
function highestAround(field: Field): Field {
  const [reach, across] = [(weightsFor(CELL).length - 1) / 2, new Float32Array(field.length)];
  for (let row = 0; row < ROWS; row++) {
    const latitude = Math.min(Math.abs(90 - row / PER_DEGREE), NARROWEST);
    const wide = (weightsFor(CELL * Math.cos(radians(latitude))).length - 1) / 2;
    for (let column = 0; column < COLUMNS; column++) {
      let most = -Infinity;
      for (let i = -wide; i <= wide; i++)
        most = Math.max(most, field[row * COLUMNS + modulo(column + i, COLUMNS)]);
      across[row * COLUMNS + column] = most;
    }
  }
  return each(field.length, (i) => {
    let most = across[i];
    for (let row = -reach; row <= reach; row++)
      most = Math.max(most, across[i + row * COLUMNS] ?? -Infinity);
    return most;
  });
}

/** Weighted sum of what is around each cell. */
function sumAround(field: Field): Field {
  const sum = new Float32Array(field.length);
  const rows = weightsFor(CELL);
  for (let row = 0; row < ROWS; row++) {
    const latitude = Math.min(Math.abs(90 - row / PER_DEGREE), NARROWEST);
    const columns = weightsFor(CELL * Math.cos(radians(latitude)));
    const reach = (columns.length - 1) / 2;
    // The sum of each column, going on from one side of the world to the other.
    const down = new Float32Array(COLUMNS + 2 * reach);
    for (let i = 0; i < rows.length; i++) {
      const other = row + i - (rows.length - 1) / 2;
      if (other < 0 || other >= ROWS) continue;
      for (let column = 0; column < COLUMNS; column++)
        down[reach + column] += rows[i] * field[other * COLUMNS + column];
    }
    down.copyWithin(0, COLUMNS, COLUMNS + reach);
    down.copyWithin(COLUMNS + reach, reach, 2 * reach);
    for (let column = 0; column < COLUMNS; column++) {
      let all = 0;
      for (let i = 0; i < columns.length; i++) all += columns[i] * down[column + i];
      sum[row * COLUMNS + column] = all;
    }
  }
  return sum;
}

function each(length: number, value: (i: number) => number): Field {
  const field = new Float32Array(length);
  for (let i = 0; i < length; i++) field[i] = value(i);
  return field;
}

/** Depth of the snow from the water in it and its density, or `NaN` where the model does not know. */
export const depthOf = (water: Field, density: Field) =>
  each(water.length, (i) => (water[i] < GLACIER ? (water[i] * WATER) / density[i] : NaN));

/** The most of two times, or `NaN` when one of them is not known. In doubt, the most severe. */
export const mostOf = (one: Field, other: Field) =>
  each(one.length, (i) => Math.max(one[i], other[i]));

/** How fast the wind blows, from its parts to the east and to the north, in m/s. */
export const speedOf = (east: Field, north: Field) =>
  each(east.length, (i) => Math.hypot(east[i], north[i]));

/**
 * What the free air holds at some altitudes, between its levels, which come from the lowest to the
 * highest.
 */
export function aloft(
  altitudes: Field,
  levels: Iterable<{ heights: Field; values: Field }>,
): Field {
  let found: Field | undefined;
  let under: { heights: Field; values: Field } | undefined;
  for (const level of levels) {
    const [last, before] = [found, under];
    found =
      !last || !before
        ? level.values
        : each(altitudes.length, (i) => {
            const part =
              (altitudes[i] - before.heights[i]) / (level.heights[i] - before.heights[i]);
            return part <= 0 ? last[i] : mix(before.values[i], level.values[i], Math.min(part, 1));
          });
    under = level;
  }
  return found!;
}

/**
 * What a layer says of each cell for a step: a value, what it gains with each meter, and the
 * altitude where this holds.
 */
export interface Step {
  values: Field;
  gains: Field;
  altitudes: Field;
}

/** Works out how the forecast changes with the altitude around each cell. */
export class Model {
  /** In meters, going on from the land over the water beside it. */
  readonly altitudes: Field;
  /** Where the free air starts, `REACH` meters over the ground of the model. */
  readonly free: Field;
  /** The highest ground of the model around each cell. */
  private tops: Field;
  private heights: Field;
  private share: Field;
  private land: Field;

  /** From the height of each cell, in meters, and the share of it that is land. */
  constructor(altitudes: Field, share: Field) {
    const land = each(share.length, (i) => Number(share[i] >= LAND));
    this.heights = altitudes;
    this.share = share;
    this.land = land;
    this.free = each(altitudes.length, (i) => altitudes[i] + REACH);
    const [count, sum] = [
      sumAround(land),
      sumAround(each(land.length, (i) => land[i] * altitudes[i])),
    ];
    this.altitudes = each(land.length, (i) =>
      land[i] || !count[i] ? altitudes[i] : sum[i] / count[i],
    );
    this.tops = highestAround(this.altitudes);
  }

  /**
   * The snow of a day, from its depth in each cell. It goes on over the water beside the land, up
   * to the shore as the map draws it. Its gain with each meter of altitude is that of the straight
   * line closest to the cells around, up to the highest of them, as nothing is known over it. The
   * gain is never below 0.
   */
  snowOf(depths: Field): Step {
    const { land, altitudes } = this;
    const around = (value: (i: number) => number) =>
      sumAround(each(land.length, (i) => (land[i] && !Number.isNaN(depths[i]) ? value(i) : 0)));
    const [count, height, square] = [
      around(() => 1),
      around((i) => altitudes[i]),
      around((i) => altitudes[i] ** 2),
    ];
    const [depth, both] = [around((i) => depths[i]), around((i) => depths[i] * altitudes[i])];
    const gains = each(land.length, (i) => {
      if (!count[i]) return 0;
      const spread = square[i] / count[i] - (height[i] / count[i]) ** 2;
      const shared = both[i] / count[i] - (height[i] / count[i]) * (depth[i] / count[i]);
      return spread < FLAT ** 2 ? 0 : Math.max(shared / spread, 0);
    });
    return {
      values: each(land.length, (i) => {
        const own = land[i] || Number.isNaN(depths[i]) ? depths[i] : depth[i] / count[i];
        return own + gains[i] * (this.tops[i] - altitudes[i]);
      }),
      gains,
      altitudes: this.tops,
    };
  }

  /**
   * The strongest gusts of a step, in km/h, from those of the model on its own ground and from the
   * wind where the free air starts, both in m/s. Summits stand in that air, which the ground of the
   * model never reaches, as it is smooth. The gain is never below 0.
   */
  gustsOf(gusts: Field, wind: Field): Step {
    return {
      values: each(gusts.length, (i) => gusts[i] * KMH),
      gains: each(gusts.length, (i) =>
        this.share[i] ? (Math.max(wind[i] * GUSTY - gusts[i], 0) * KMH) / REACH : 0,
      ),
      altitudes: this.heights,
    };
  }

  /**
   * The water that falls in a step, in mm, and the altitude from which it is snow, from the
   * temperature of the cells in degrees.
   */
  rainOf(water: Field, temperatures: Field): Step {
    return {
      values: each(water.length, (i) => (water[i] < DRY ? 0 : water[i])),
      gains: new Float32Array(water.length),
      altitudes: each(water.length, (i) => this.heights[i] - (temperatures[i] - SNOWS) / LAPSE),
    };
  }

  /** The altitude where it freezes, from the temperature of the cells in degrees. */
  temperatureOf(temperatures: Field): Step {
    return {
      values: new Float32Array(temperatures.length).fill(1),
      gains: new Float32Array(temperatures.length),
      altitudes: each(temperatures.length, (i) => this.heights[i] - temperatures[i] / LAPSE),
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

  /** The clouds of a step, in percent of the sky, from the shares at its start and at its end. */
  cloudsOf(before: Field, after: Field): Step {
    const none = new Float32Array(before.length);
    return {
      values: each(before.length, (i) => 50 * (before[i] + after[i])),
      gains: none,
      altitudes: none,
    };
  }

  /** Share of the land that has snow, each cell counting for its width. */
  shareUnder({ values, gains, altitudes }: Step) {
    let [all, white] = [0, 0];
    this.land.forEach((land, i) => {
      const width = land * Math.cos(radians(90 - Math.floor(i / COLUMNS) / PER_DEGREE));
      all += width;
      const own = values[i] - gains[i] * (altitudes[i] - this.altitudes[i]);
      if (!(own < SNOW_COVER)) white += width;
    });
    return white / all;
  }

  /** What a step says of a place between four cells, or `null` when most of them are not known. */
  at({ values, gains, altitudes }: Step, longitude: number, latitude: number): Sample | null {
    const [x, y] = [(longitude + 180) * PER_DEGREE, (90 - latitude) * PER_DEGREE];
    const [column, row] = [Math.floor(x), Math.floor(y)];
    let [known, value, gain, altitude, lost] = [0, 0, 0, 0, 0];
    for (let i = 0; i < 4; i++) {
      const [right, below] = [i % 2, i >> 1];
      const cell = Math.min(row + below, ROWS - 1) * COLUMNS + modulo(column + right, COLUMNS);
      const share = Math.abs(1 - right - x + column) * Math.abs(1 - below - y + row);
      if (Number.isNaN(values[cell])) continue;
      known += share;
      value += share * values[cell];
      gain += share * gains[cell];
      altitude += share * altitudes[cell];
      lost += share * gains[cell] * altitudes[cell];
    }
    if (known < 0.5) return null;
    // The mean of the lines of the four cells, at the mean altitude.
    altitude /= known;
    return {
      value: Math.max((value - lost + gain * altitude) / known, 0),
      gain: gain / known,
      altitude,
    };
  }
}
