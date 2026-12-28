import { EARTH_CIRCUMFERENCE, fromTile, TILE_SIZE } from "@rando/engine";
import type { PhotoSun } from "@rando/scene";
import { once } from "./fetch.ts";
import { load } from "./photo.ts";
import { loadHeights } from "./relief.ts";

/** Finest zoom of the pictures in which the sun is looked for. They show whole valleys, with both their sides. */
const VALLEYS = 12;
/** Side of the pictures in which the sun is looked for, and pixels from one point that is looked at to the next. */
const SIZE = 128;
const STEP = 3;
const AZIMUTHS = Array.from({ length: 24 }, (_, i) => i * 15);
const ALTITUDES = [25, 35, 45, 55, 65];
/** Light of the sky compared to that of the sun, and darkest ground. */
const SKY = 0.15;
const DARKEST = 0.01;
/** Share of the differences in a photo that its light must explain to be fully trusted. The rest comes from the ground itself. */
const TRUSTED = 0.08;

const LIGHT = Float32Array.from({ length: 256 }, (_, value) => (value / 255) ** 2.2);

/** Logarithm of the light in each pixel of a small copy of a picture. */
function readLight(picture: ImageBitmap) {
  const context = new OffscreenCanvas(SIZE, SIZE).getContext("2d", { alpha: false, willReadFrequently: true })!;
  context.imageSmoothingQuality = "high";
  context.drawImage(picture, 0, 0, SIZE, SIZE);
  const { data } = context.getImageData(0, 0, SIZE, SIZE);
  return Float32Array.from({ length: SIZE * SIZE }, (_, i) => Math.log(0.21 * LIGHT[data[i * 4]] + 0.72 * LIGHT[data[i * 4 + 1]] + 0.07 * LIGHT[data[i * 4 + 2]] + DARKEST));
}

/**
 * What each place of the sun explains of a photo. Taking the right light out leaves only the differences of the ground itself, so it
 * makes the photo more even. A shade that is not in the photo makes it less even, and counts against that place.
 */
const compare = once(async (z: number, x: number, y: number) => {
  const [photo, relief] = await Promise.all([load(z, x, y, { priority: "low" }), loadHeights(z, x, y, { priority: "low" })]);
  if (!photo || !relief) return null;
  const light = readLight(photo);
  const scale = TILE_SIZE / SIZE;
  const heights = Float32Array.from({ length: SIZE * SIZE }, (_, i) => relief[(Math.floor(i / SIZE) * TILE_SIZE + (i % SIZE)) * scale]);
  const metres = (EARTH_CIRCUMFERENCE * Math.cos((fromTile([x, y + 0.5], z)[1] * Math.PI) / 180)) / 2 ** z / SIZE;
  const slopeAt = (i: number) => [heights[i + 1] - heights[i - 1], heights[i + SIZE] - heights[i - SIZE]].map((rise) => rise / 2 / metres);
  const points: number[] = [];
  for (let row = 2; row < SIZE - 2; row += STEP) for (let column = 2; column < SIZE - 2; column += STEP) points.push(row * SIZE + column);
  const slopes = points.map(slopeAt);
  const seen = points.map((i) => light[i]);
  const differences = variance(seen);

  const explained = AZIMUTHS.flatMap((azimuth) => {
    const turn = (azimuth * Math.PI) / 180;
    const [east, south] = [Math.sin(turn), -Math.cos(turn)];
    // Slope up to the highest mountain in that direction.
    const horizons = points.map((i) => {
      let highest = 0;
      for (let away = 2; away < SIZE / 2; away = away * 1.25 + 0.5) {
        const [column, row] = [Math.round((i % SIZE) + east * away), Math.round(Math.floor(i / SIZE) + south * away)];
        if (column < 0 || row < 0 || column >= SIZE || row >= SIZE) break;
        highest = Math.max(highest, (heights[row * SIZE + column] - heights[i]) / away / metres);
      }
      return highest;
    });
    return ALTITUDES.map((altitude) => {
      const [flat, up] = [Math.cos((altitude * Math.PI) / 180), Math.sin((altitude * Math.PI) / 180)];
      const left = slopes.map(([a, b], i) => {
        const facing = horizons[i] > up / flat ? 0 : Math.max((up - (a * east + b * south) * flat) / Math.hypot(a, b, 1), 0);
        return seen[i] - Math.log(facing + SKY);
      });
      return differences - variance(left);
    });
  });
  return { differences, explained };
});

function variance(values: number[]) {
  const mean = values.reduce((sum, value) => sum + value, 0) / values.length;
  return values.reduce((sum, value) => sum + (value - mean) ** 2, 0) / values.length;
}

/**
 * Where the sun was in a photo of the map: where it explains best its light and its shade, given the relief. Nine pictures beside each
 * other tell more than one.
 */
export async function findPhotoSun(z: number, x: number, y: number): Promise<PhotoSun> {
  // The map draws each photo from pictures one zoom finer.
  const zoom = Math.min(z + 1, VALLEYS);
  const [column, row] = [x, y].map((place) => Math.floor(place * 2 ** (zoom - z)));
  const world = 2 ** zoom;
  const around = [-1, 0, 1].flatMap((down) => [-1, 0, 1].map((aside) => [(column + aside + world) % world, row + down]));
  const found = (await Promise.all(around.filter(([, place]) => place >= 0 && place < world).map(([a, b]) => compare(zoom, a, b)))).filter((one) => one !== null);
  const differences = found.reduce((sum, one) => sum + one.differences, 0);
  const scores = AZIMUTHS.flatMap((_, i) => ALTITUDES.map((_, j) => found.reduce((sum, one) => sum + one.explained[i * ALTITUDES.length + j], 0) / (differences || 1)));
  const best = scores.indexOf(Math.max(...scores));
  return {
    azimuth: AZIMUTHS[Math.floor(best / ALTITUDES.length)], altitude: ALTITUDES[best % ALTITUDES.length],
    trust: Math.min(1, Math.max(0, scores[best] / TRUSTED)),
  };
}
