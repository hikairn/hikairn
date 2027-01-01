import { EARTH_RADIUS, modulo, radians } from "@hikairn/engine";

/**
 * Side of the squares that triangles are sorted in, in degrees. Nothing further than this is looked
 * for around a place.
 */
const SQUARE = 0.5;
const [ACROSS, DOWN] = [360 / SQUARE, 180 / SQUARE];

/** How many triangles count at a place. */
export const COUNTED = 3;
/**
 * Triangles that count at some places, or -1, then how much each one does, a few for each place.
 * Together they make 1.
 */
export interface Blends {
  triangles: Int32Array;
  shares: Float32Array;
}

/** The triangles of the model, which are all as large, by where their centers are in degrees. */
export class Triangles {
  readonly count: number;
  private latitudes: Float32Array;
  private longitudes: Float32Array;
  /** The same on a sphere whose radius is 1, three numbers for each. */
  private places: Float64Array;
  private squares: number[][] = Array.from({ length: ACROSS * DOWN }, () => []);
  /** Those around the last square that was looked at. */
  private near = { square: -1, triangles: [] as number[] };

  constructor(latitudes: Float32Array, longitudes: Float32Array) {
    this.count = latitudes.length;
    this.latitudes = latitudes;
    this.longitudes = longitudes;
    this.places = new Float64Array(3 * this.count);
    for (let i = 0; i < this.count; i++) {
      this.places.set(onSphere(latitudes[i], longitudes[i]), 3 * i);
      this.squares[squareOf(latitudes[i], longitudes[i])].push(i);
    }
  }

  /** Those in the square of a place and in the ones around. */
  private around(latitude: number, longitude: number) {
    const square = squareOf(latitude, longitude);
    if (square !== this.near.square) {
      const [column, row] = [square % ACROSS, Math.floor(square / ACROSS)];
      // Squares get narrower toward the poles, so more of them are as close.
      const wide = Math.min(Math.ceil(1 / Math.cos(radians(latitude))), ACROSS / 2);
      const triangles = [];
      for (let y = Math.max(row - 1, 0); y <= Math.min(row + 1, DOWN - 1); y++)
        for (let x = column - wide; x <= column + wide; x++)
          triangles.push(...this.squares[y * ACROSS + modulo(x, ACROSS)]);
      this.near = { square, triangles };
    }
    return this.near.triangles;
  }

  /** How close a triangle is to a place on the sphere, from -1 on the other side to 1 there. */
  private closeness([x, y, z]: readonly [number, number, number], i: number) {
    return x * this.places[3 * i] + y * this.places[3 * i + 1] + z * this.places[3 * i + 2];
  }

  /** Goes through some triangles, each one with those of them that are so many meters around it. */
  eachAround(
    meters: number,
    among: (triangle: number) => boolean,
    work: (triangle: number, around: number[]) => void,
  ) {
    const least = Math.cos(meters / EARTH_RADIUS);
    // Square by square, as what is around is then only looked for once.
    for (const square of this.squares)
      for (const i of square) {
        if (!among(i)) continue;
        const place = onSphere(this.latitudes[i], this.longitudes[i]);
        const around = this.around(this.latitudes[i], this.longitudes[i]);
        work(
          i,
          around.filter((other) => this.closeness(place, other) >= least && among(other)),
        );
      }
  }

  /**
   * The closest ones to some places. Each one counts less as it is further, down to nothing where
   * the next one is, so that nothing jumps from a place to another.
   */
  blend(
    count: number,
    placeAt: (i: number) => readonly [longitude: number, latitude: number],
    among: (triangle: number) => boolean = () => true,
  ): Blends {
    const blends = {
      triangles: new Int32Array(COUNTED * count).fill(-1),
      shares: new Float32Array(COUNTED * count),
    };
    for (let i = 0; i < count; i++) {
      const [longitude, latitude] = placeAt(i);
      const place = onSphere(latitude, longitude);
      const found = Array.from({ length: COUNTED + 1 }, () => ({ triangle: -1, close: -1 }));
      for (const triangle of this.around(latitude, longitude)) {
        const close = this.closeness(place, triangle);
        if (close <= found[COUNTED].close || !among(triangle)) continue;
        found[COUNTED] = { triangle, close };
        for (let rank = COUNTED; rank && found[rank - 1].close < close; rank--)
          [found[rank - 1], found[rank]] = [found[rank], found[rank - 1]];
      }
      if (found[COUNTED].triangle < 0) continue;
      const away = found.map(({ close }) => Math.acos(Math.min(close, 1)));
      const shares = away.slice(0, COUNTED).map((one) => away[COUNTED] - one);
      const all = shares.reduce((sum, share) => sum + share);
      shares.forEach((share, rank) => {
        blends.triangles[COUNTED * i + rank] = found[rank].triangle;
        blends.shares[COUNTED * i + rank] = share / all;
      });
    }
    return blends;
  }
}

function squareOf(latitude: number, longitude: number) {
  const row = Math.min(Math.floor((90 - latitude) / SQUARE), DOWN - 1);
  return row * ACROSS + modulo(Math.floor((longitude + 180) / SQUARE), ACROSS);
}

/** A place on a sphere whose radius is 1. */
function onSphere(latitude: number, longitude: number) {
  const [up, east] = [radians(latitude), radians(longitude)];
  return [Math.cos(up) * Math.cos(east), Math.cos(up) * Math.sin(east), Math.sin(up)] as const;
}
