import { EARTH_CIRCUMFERENCE, modulo, radians } from "@hikairn/engine";
import { BANDS, type Sample } from "./tiles.ts";

/** Cells of the model across the world and from a pole to the other, both included. */
export const [COLUMNS, ROWS] = [3600, 1801];
/** Cells in a degree. The first one is at 180 degrees west, on the north pole. */
export const PER_DEGREE = 10;

/** Water in the snow from which nothing is known, in meters: the model gives 10 m to every glacier, and its grid spreads some of it beside them. */
const GLACIER = 3;
/** Water weighs this much for each cubic meter, in kilograms. */
const WATER = 1000;
/** How far around a cell the snow tells how it changes with the altitude: the standard deviation of its weight, in meters, then how many of them count. */
const [AROUND, COUNTED] = [20_000, 2];
/** Meters across a cell, from north to south. */
const CELL = EARTH_CIRCUMFERENCE / 360 / PER_DEGREE;
/** Altitudes that differ by less than this, as a standard deviation in meters, tell nothing. */
const FLAT = 100;
/** Closest to a pole that cells get narrower, in degrees. */
const NARROWEST = 80;

type Field = Float32Array<ArrayBuffer>;

/** Weights of the cells around one, from the first to the last, when a cell is so many meters wide. */
function weightsFor(cell: number) {
  const reach = Math.ceil((COUNTED * AROUND) / cell);
  return Array.from({ length: 2 * reach + 1 }, (_, i) => Math.exp(-0.5 * (((i - reach) * cell) / AROUND) ** 2));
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
      for (let column = 0; column < COLUMNS; column++) down[reach + column] += rows[i] * field[other * COLUMNS + column];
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
export const depthOf = (water: Field, density: Field) => each(water.length, (i) => (water[i] < GLACIER ? (water[i] * WATER) / density[i] : NaN));

/** The deepest of two times, or `NaN` when one of them is not known. */
export const deepest = (one: Field, other: Field) => each(one.length, (i) => Math.max(one[i], other[i]));

/** The snow of a day in each cell. */
export interface Day {
  depths: Field;
  gains: Field;
}

/** Works out how the snow changes with the altitude around each cell. */
export class Model {
  /** In meters, going on from the land over the water beside it. */
  readonly altitudes: Field;
  private land: Field;

  constructor(altitudes: Field, land: Field) {
    this.land = land;
    const [count, sum] = [sumAround(land), sumAround(each(land.length, (i) => land[i] * altitudes[i]))];
    this.altitudes = each(land.length, (i) => (land[i] || !count[i] ? altitudes[i] : sum[i] / count[i]));
  }

  /**
   * The snow of a day, from its depth in each cell. It goes on over the water beside the land, up to the shore as the map draws it. Its gain with each meter of altitude is that of the straight line closest to the cells around.
   * Snow never gets thinner higher up: where it does, it is for another reason.
   */
  snowOf(depths: Field): Day {
    const { land, altitudes } = this;
    const around = (value: (i: number) => number) => sumAround(each(land.length, (i) => (land[i] && !Number.isNaN(depths[i]) ? value(i) : 0)));
    const [count, height, square] = [around(() => 1), around((i) => altitudes[i]), around((i) => altitudes[i] ** 2)];
    const [depth, both] = [around((i) => depths[i]), around((i) => depths[i] * altitudes[i])];
    return {
      depths: each(land.length, (i) => (land[i] || Number.isNaN(depths[i]) ? depths[i] : depth[i] / count[i])),
      gains: each(land.length, (i) => {
        if (!count[i]) return 0;
        const spread = square[i] / count[i] - (height[i] / count[i]) ** 2;
        return spread < FLAT ** 2 ? 0 : Math.max((both[i] / count[i] - (height[i] / count[i]) * (depth[i] / count[i])) / spread, 0);
      }),
    };
  }

  /** Share of the land that has snow, each cell counting for its width. */
  shareUnder({ depths }: Day) {
    let [all, white] = [0, 0];
    this.land.forEach((land, i) => {
      const width = land * Math.cos(radians(90 - Math.floor(i / COLUMNS) / PER_DEGREE));
      all += width;
      if (!(depths[i] < BANDS[0])) white += width;
    });
    return white / all;
  }

  /** The snow of a place between four cells, or `null` when most of them are not known. */
  at({ depths, gains }: Day, longitude: number, latitude: number): Sample | null {
    const [x, y] = [(longitude + 180) * PER_DEGREE, (90 - latitude) * PER_DEGREE];
    const [column, row] = [Math.floor(x), Math.floor(y)];
    let [known, depth, gain, altitude, lost] = [0, 0, 0, 0, 0];
    for (let i = 0; i < 4; i++) {
      const [right, below] = [i % 2, i >> 1];
      const cell = Math.min(row + below, ROWS - 1) * COLUMNS + modulo(column + right, COLUMNS);
      const share = Math.abs(1 - right - x + column) * Math.abs(1 - below - y + row);
      if (Number.isNaN(depths[cell])) continue;
      known += share;
      depth += share * depths[cell];
      gain += share * gains[cell];
      altitude += share * this.altitudes[cell];
      lost += share * gains[cell] * this.altitudes[cell];
    }
    if (known < 0.5) return null;
    // The mean of the lines of the four cells, at the mean altitude.
    altitude /= known;
    return { depth: Math.max((depth - lost + gain * altitude) / known, 0), gain: gain / known, altitude };
  }
}
