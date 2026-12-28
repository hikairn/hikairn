import { TILE_SIZE } from "@rando/engine";
import { once } from "./fetch.ts";
import { openMap, type Paint } from "./paint.ts";
import { loadPicture } from "./picture.ts";
import { EARTH_TILES, tileUrl } from "./sources.ts";

/** Last zoom of the pictures of the whole Earth, which are the same everywhere, then first one of those taken from closer. */
const WHOLE = 6;
const CLOSER = 7;
/** Darkest part of a colour from which a picture is too bright to tell it, then from which it tells nothing. */
const BLINDED = [190, 235] as const;
/** How much greener than grey a colour is where plants start to cover the ground, then where nothing else shows. */
const PLANTS = [0.02, 0.14] as const;
/** What is under ice, or where nobody looked. */
const ROCK = [141, 136, 128];
/** Brightness between which a picture tells how pale the ground is. Darker, it is in the shade. Brighter, it is blinded. */
const [DIM, PALE] = [75, 125];
const ICE = [{ layer: "landcover", wanted: (tags) => tags.class === "ice", colour: "#fff" }] satisfies Paint[];
/** Squares across a tile for what changes slowly. */
const GRID = 32;

const smooth = ([from, to]: readonly [number, number], value: number) => {
  const share = Math.min(Math.max((value - from) / (to - from), 0), 1);
  return share * share * (3 - 2 * share);
};

/** The last pictures, 1 MB each. */
const pictureOf = once(async (z: number, x: number, y: number) => (await loadPicture(tileUrl(EARTH_TILES, z, x, y)))?.data ?? null, 12);

/** Reads the picture of a zoom at the places of a finer tile, given from 0 to 1. */
async function reader(zoom: number, z: number, x: number, y: number) {
  const span = 2 ** (z - zoom);
  const [column, row] = [x, y].map((place) => Math.floor(place / span));
  const pixels = await pictureOf(zoom, column, row);
  return (east: number, south: number, part: number) => {
    if (!pixels) return 0;
    const [left, top] = [(x + east) / span - column, (y + south) / span - row].map((place) => Math.min(Math.max(place * TILE_SIZE - 0.5, 0), TILE_SIZE - 1.001));
    const at = (Math.floor(top) * TILE_SIZE + Math.floor(left)) * 4 + part;
    const [across, down] = [left % 1, top % 1];
    const mix = (from: number) => pixels[from] + (pixels[from + 4] - pixels[from]) * across;
    return mix(at) + (mix(at + TILE_SIZE * 4) - mix(at)) * down;
  };
}

/**
 * How much to change each colour of a tile, on a grid. Deserts are too bright for the pictures taken from closer, which show them white.
 * They take there the colour that they have from space, and only keep their own detail.
 */
async function correctionOf(z: number, x: number, y: number) {
  if (z < CLOSER) return null;
  const [close, whole] = await Promise.all([reader(CLOSER, z, x, y), reader(WHOLE, z, x, y)]);
  const grid = new Float32Array((GRID + 1) ** 2 * 3).fill(1);
  let changed = false;
  for (let i = 0; i < (GRID + 1) ** 2; i++) {
    const [east, south] = [(i % (GRID + 1)) / GRID, Math.floor(i / (GRID + 1)) / GRID];
    const seen = [0, 1, 2].map((part) => close(east, south, part));
    const share = smooth(BLINDED, Math.min(...seen));
    if (!share) continue;
    changed = true;
    for (let part = 0; part < 3; part++) grid[i * 3 + part] = 1 + share * (whole(east, south, part) / seen[part] - 1);
  }
  return changed ? grid : null;
}

/** True colours of a tile as red, green and blue, or `null` where nobody looked, far out at sea. */
export const loadColours = once(async (z: number, x: number, y: number) => {
  const [picture, correction] = await Promise.all([pictureOf(z, x, y), correctionOf(z, x, y)]);
  if (!picture) return null;
  const colours = new Uint8ClampedArray(TILE_SIZE ** 2 * 3);
  for (let i = 0; i < TILE_SIZE ** 2; i++) {
    const [column, row] = [((i % TILE_SIZE) + 0.5) * (GRID / TILE_SIZE), (Math.floor(i / TILE_SIZE) + 0.5) * (GRID / TILE_SIZE)];
    const at = (Math.floor(row) * (GRID + 1) + Math.floor(column)) * 3;
    const [across, down] = [column % 1, row % 1];
    for (let part = 0; part < 3; part++) {
      let change = 1;
      if (correction) {
        const mix = (from: number) => correction[from] + (correction[from + 3] - correction[from]) * across;
        const [top, bottom] = [mix(at + part), mix(at + part + (GRID + 1) * 3)];
        change = top + (bottom - top) * down;
      }
      colours[i * 3 + part] = picture[i * 4 + part] * change;
    }
  }
  return colours;
}, 12);

/** Share of the ground that plants cover, from its colour. */
export const plantsIn = (red: number, green: number, blue: number) => smooth(PLANTS, (2 * green - red - blue) / (red + green + blue + 1));

/** Colour in even light: the pictures hold the light of their own hour, bright on some sides and blue in the shade of the others. */
function evened([red, green, blue]: ArrayLike<number> & Iterable<number>) {
  const bright = 0.21 * red + 0.72 * green + 0.07 * blue;
  const even = bright < DIM ? DIM - 0.6 * (DIM - bright) : bright > PALE ? PALE + 0.45 * (bright - PALE) : bright;
  const grey = blue > red ? 0.7 : 0;
  return [red, green, blue].map((part) => ((part + (bright - part) * grey) * even) / Math.max(bright, 1));
}

/** The ground of a tile, as the scene asks for it. */
export async function loadSoil(z: number, x: number, y: number) {
  const [colours, paint] = await Promise.all([loadColours(z, x, y), openMap(z, x, y)]);
  const ice = paint(ICE, TILE_SIZE);
  const soil = new Uint8Array(TILE_SIZE ** 2 * 4);
  for (let i = 0; i < TILE_SIZE ** 2; i++) {
    const seen = colours ? colours.subarray(i * 3, i * 3 + 3) : ROCK;
    const frozen = (ice?.[i * 4] ?? 0) / 255;
    const plants = colours ? plantsIn(seen[0], seen[1], seen[2]) * (1 - frozen) : 0;
    soil.set(evened(seen).map((part, k) => Math.min(Math.round(part + (ROCK[k] - part) * frozen), 255)), i * 4);
    soil[i * 4 + 3] = Math.round(192 + 63 * (plants - frozen));
  }
  return soil;
}
