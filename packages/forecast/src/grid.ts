import { modulo, radians } from "@hikairn/engine";

/** Cells in a degree, about as wide as those of the model. */
export const PER_DEGREE = 8;
/**
 * Cells across the world and from a pole to the other, both included. The first one is at 180
 * degrees west, on the north pole.
 */
export const [COLUMNS, ROWS] = [360 * PER_DEGREE, 180 * PER_DEGREE + 1];

/** Side of the squares that cells of the model are sorted in, in degrees. None of them is empty. */
const SQUARE = 0.5;
const [ACROSS, DOWN] = [360 / SQUARE, 180 / SQUARE];

/** A place on a sphere whose radius is 1. */
function onSphere(latitude: number, longitude: number) {
  const [up, east] = [radians(latitude), radians(longitude)];
  return [Math.cos(up) * Math.cos(east), Math.cos(up) * Math.sin(east), Math.sin(up)] as const;
}

/**
 * The model has triangles. This gives the closest one to each cell of our grid, from where their
 * centers are, in degrees.
 */
export function closestTo(latitudes: Float32Array, longitudes: Float32Array) {
  const centers = new Float64Array(3 * latitudes.length);
  latitudes.forEach((latitude, i) => centers.set(onSphere(latitude, longitudes[i]), 3 * i));
  const squares: number[][] = Array.from({ length: ACROSS * DOWN }, () => []);
  const rowOf = (latitude: number) => Math.min(Math.floor((90 - latitude) / SQUARE), DOWN - 1);
  const columnOf = (longitude: number) => modulo(Math.floor((longitude + 180) / SQUARE), ACROSS);
  latitudes.forEach((latitude, i) =>
    squares[rowOf(latitude) * ACROSS + columnOf(longitudes[i])].push(i),
  );
  const closest = new Uint32Array(COLUMNS * ROWS);
  for (let row = 0; row < ROWS; row++) {
    const latitude = 90 - row / PER_DEGREE;
    const square = rowOf(latitude);
    // Squares get narrower toward the poles, so more of them are as close.
    const narrow = Math.max(Math.cos(radians(latitude)), 2 / ACROSS);
    const wide = Math.ceil(1 / narrow);
    let around: number[] = [];
    for (let column = 0; column < COLUMNS; column++) {
      const longitude = column / PER_DEGREE - 180;
      if (column % (SQUARE * PER_DEGREE) === 0) {
        around = [];
        for (let y = Math.max(square - 1, 0); y <= Math.min(square + 1, DOWN - 1); y++)
          for (let x = -wide; x <= wide; x++)
            around.push(...squares[y * ACROSS + modulo(columnOf(longitude) + x, ACROSS)]);
      }
      const [a, b, c] = onSphere(latitude, longitude);
      let [best, nearest] = [-1, -Infinity];
      for (const i of around) {
        const near = a * centers[3 * i] + b * centers[3 * i + 1] + c * centers[3 * i + 2];
        if (near > nearest) [best, nearest] = [i, near];
      }
      closest[row * COLUMNS + column] = best;
    }
  }
  return closest;
}
