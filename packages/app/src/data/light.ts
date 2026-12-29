import { decodeTerrarium, fromTile, TILE_SIZE, worldMetres } from "@rando/engine";
import { once } from "./fetch.ts";
import { loadPicture } from "./picture.ts";
import { RELIEF_TILES, tileUrl } from "./sources.ts";
import { directionOf, sunAt, usualSun } from "./sun.ts";

/** Zooms between a tile and the wider one that says which shadows come in from its sides. */
const WIDER = 2;
/** Tiles remembered, 1 MB each. */
const KEPT = 48;
/** Light of the sky, that of the sun being 1 straight above. */
const SKY = 0.35;
/** Light left at night. */
const NIGHT = 0.12;
/** Share of the light of the sun that the air stops when it is straight above. */
const STOPPED = 0.12;
/** Height of the sun in the usual light, as a sine. */
const USUAL = 0.766;
/** Heights that are always in the sun, or never. */
const [LIT, DARK] = [-1e5, 1e5];
/** Colour of the shade, in bytes. */
const SHADE = [16, 20, 34];

const heightsOf = once(async (z: number, x: number, y: number) => {
  const picture = await loadPicture(tileUrl(RELIEF_TILES, z, x, y));
  return picture && decodeTerrarium(picture.data, 4);
}, KEPT);

/** The sun from a place, or that of the usual morning without any time. */
const sunOver = (z: number, x: number, y: number, moment: number | null) => {
  const place = fromTile([x + 0.5, y + 0.5], z);
  return { place, sun: directionOf(moment === null ? usualSun(place[1]) : sunAt(moment, place)) };
};

/**
 * Height under which each pixel of a tile gets no sun. It is found in one pass, from the side of the sun on: the shadow of a pixel is that of
 * the one before, or of its ground when that is higher, brought down by the slope of the light. What comes in from the sides is read in a wider tile.
 */
const shadowsOf = once(async (z: number, x: number, y: number, moment: number | null): Promise<Float32Array | null> => {
  const [heights, wider] = await Promise.all([
    heightsOf(z, x, y), z >= WIDER ? shadowsOf(z - WIDER, x >> WIDER, y >> WIDER, moment) : null,
  ]);
  if (!heights) return null;
  const { place, sun: [east, south, up] } = sunOver(z, x, y, moment);
  const shadows = new Float32Array(TILE_SIZE * TILE_SIZE).fill(LIT);
  if (up <= 0) return shadows.fill(DARK);
  const across = Math.abs(east) > Math.abs(south);
  const [main, side] = across ? [east, south] : [south, east];
  const forward = Math.sign(main) || 1;
  const aside = side / Math.abs(main || 1);
  const [along, beside] = across ? [1, TILE_SIZE] : [TILE_SIZE, 1];
  const drop = (worldMetres(place[1]) / 2 ** z / TILE_SIZE) * (up / Math.abs(main || 1));
  const share = 2 ** -WIDER;
  const [left, top] = [(x * share % 1) * TILE_SIZE, (y * share % 1) * TILE_SIZE];
  const last = TILE_SIZE - 1;
  /** The higher of the ground and of its shadow, outside the tile. */
  const outside = (step: number, off: number) => {
    if (!wider) return LIT;
    const [px, py] = across ? [step, off] : [off, step];
    const [wx, wy] = [left + (px + 0.5) * share - 0.5, top + (py + 0.5) * share - 0.5].map((at) => Math.min(Math.max(at, 0), last - 0.001));
    const corner = Math.floor(wy) * TILE_SIZE + Math.floor(wx);
    const [fx, fy] = [wx % 1, wy % 1];
    return (wider[corner] * (1 - fx) + wider[corner + 1] * fx) * (1 - fy) + (wider[corner + TILE_SIZE] * (1 - fx) + wider[corner + TILE_SIZE + 1] * fx) * fy;
  };
  for (let i = 0; i < TILE_SIZE; i++) {
    const step = forward > 0 ? last - i : i;
    const before = step + forward;
    for (let j = 0; j < TILE_SIZE; j++) {
      const from = j + aside;
      const low = Math.floor(from);
      const at = step * along + j * beside;
      let shadow;
      if (before < 0 || before > last || low < 0 || low >= last) shadow = outside(before, from);
      else {
        const one = before * along + low * beside;
        const part = from - low;
        shadow = Math.max(heights[one], shadows[one]) * (1 - part) + Math.max(heights[one + beside], shadows[one + beside]) * part;
      }
      shadows[at] = shadow - drop;
    }
  }
  // Those who read it from outside only need what throws the shadow.
  return shadows.map((shadow, i) => Math.max(shadow, heights[i]));
}, KEPT);

/** The light on a tile, as a picture to lay on the map: what gets less than flat ground at the usual time gets darker, the rest a little brighter. */
export async function drawLight(z: number, x: number, y: number, moment: number | null) {
  const [heights, shadows] = await Promise.all([heightsOf(z, x, y), shadowsOf(z, x, y, moment)]);
  if (!heights || !shadows) return null;
  const { place, sun: [east, south, up] } = sunOver(z, x, y, moment);
  const metres = worldMetres(place[1]) / 2 ** z / TILE_SIZE;
  const sunLight = up > 0 ? Math.exp(-STOPPED / Math.max(up, 0.02)) : 0;
  const skyLight = SKY * Math.min(Math.max(up * 4 + 0.4, 0), 1);
  const usual = Math.exp(-STOPPED / USUAL) * USUAL + SKY;
  const picture = new ImageData(TILE_SIZE, TILE_SIZE);
  const last = TILE_SIZE - 1;
  for (let row = 0, at = 0; row < TILE_SIZE; row++) {
    const [above, below] = [row ? TILE_SIZE : 0, row < last ? TILE_SIZE : 0];
    for (let column = 0; column < TILE_SIZE; column++, at++) {
      const [before, after] = [column ? 1 : 0, column < last ? 1 : 0];
      const toEast = (heights[at + after] - heights[at - before]) / ((before + after) * metres);
      const toSouth = (heights[at + below] - heights[at - above]) / ((above + below) / TILE_SIZE * metres);
      const facing = 1 / Math.sqrt(1 + toEast * toEast + toSouth * toSouth);
      const turned = Math.max((up - east * toEast - south * toSouth) * facing, 0);
      // The edge of a shadow spreads over about a pixel.
      const lit = Math.max(1 - (shadows[at] - heights[at]) / metres, 0);
      const light = Math.max(turned * lit * sunLight + skyLight * (0.5 + 0.5 * facing), NIGHT) / usual;
      const seen = light ** (1 / 2.2);
      const to = at * 4;
      if (seen < 1) {
        [picture.data[to], picture.data[to + 1], picture.data[to + 2]] = SHADE;
        picture.data[to + 3] = (1 - seen) * 255;
      } else {
        picture.data[to] = picture.data[to + 1] = picture.data[to + 2] = 255;
        picture.data[to + 3] = Math.min(seen - 1, 0.3) * 255;
      }
    }
  }
  return createImageBitmap(picture);
}
