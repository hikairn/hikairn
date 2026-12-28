import { TILE_SIZE } from "@rando/engine";
import { once } from "./fetch.ts";
import { loadPicture } from "./picture.ts";
import { COVER_TILES, tileUrl } from "./sources.ts";

interface Kind {
  /** Colour that stands for it in the tiles. */
  seen: number;
  /** Colour of the real ground in full light. Under snow, it is that of rock. */
  own: number;
  /** Whether trees may grow there, then whether they do. */
  trees?: boolean;
  wooded?: boolean;
  snow?: boolean;
}

/** All that ESA WorldCover tells apart. */
const KINDS = {
  wood: { seen: 0x006400, own: 0x434e39, trees: true, wooded: true },
  shrubs: { seen: 0xffbb22, own: 0x6d7053, trees: true },
  grass: { seen: 0xffff4c, own: 0x7b8059, trees: true },
  crops: { seen: 0xf096ff, own: 0x98916a, trees: true },
  town: { seen: 0xfa0000, own: 0x9a958b, trees: true },
  bare: { seen: 0xb4b4b4, own: 0x9b9386 },
  snow: { seen: 0xf0f0f0, own: 0x9b9386, snow: true },
  water: { seen: 0x0064c8, own: 0x7d8677 },
  marsh: { seen: 0x0096a0, own: 0x676e51, trees: true },
  mangrove: { seen: 0x00cf75, own: 0x434e39, trees: true, wooded: true },
  moss: { seen: 0xfae6a0, own: 0x85835f },
} satisfies Record<string, Kind>;
const kinds = new Map<number, Kind>(Object.values(KINDS).map((kind) => [kind.seen, kind]));

/** Finest zoom of these tiles, and their side in pixels. */
const FINEST = 13;
const SIDE = 256;

/** Pictures of the last tiles, 256 kB each, as the colours of a place, its trees and the tile around it all need them. */
const pictureOf = once(async (z: number, x: number, y: number) => {
  const picture = await loadPicture(tileUrl(COVER_TILES, z, x, y));
  return picture && new Uint32Array(picture.data.buffer);
}, 48);

/** What covers each pixel of a tile of `TILE_SIZE`. The source only leaves out the open sea and Antarctica. */
export async function loadKinds(z: number, x: number, y: number) {
  // Its tiles are half as wide, so those of the next zoom are as fine as needed.
  const zoom = Math.min(z + 1, FINEST);
  const up = z + 1 - zoom;
  const across = Math.max(TILE_SIZE / SIDE >> up, 1);
  const [left, top] = [x, y].map((place) => (place * TILE_SIZE) / SIDE / 2 ** up);
  const pictures = await Promise.all(Array.from({ length: across * across }, (_, i) => pictureOf(zoom, left + (i % across), top + Math.floor(i / across))));
  return (i: number): Kind => {
    const [column, row] = [(i % TILE_SIZE) >> up, Math.floor(i / TILE_SIZE) >> up];
    const picture = pictures[Math.floor(row / SIDE) * across + Math.floor(column / SIDE)];
    if (!picture) return KINDS.snow;
    // The first byte is red.
    const seen = picture[(row % SIDE) * SIDE + (column % SIDE)];
    return kinds.get(((seen & 0xff) << 16) | (seen & 0xff00) | ((seen >> 16) & 0xff)) ?? KINDS.snow;
  };
}

/** What is added to each pixel of a square of four by four before it is rounded down. Their mean is then exact, by Bayer, 1973. */
const ROUNDING = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((rank) => (rank + 0.5) / 16);

/** The ground of a tile, as the scene asks for it. */
export async function loadSoil(z: number, x: number, y: number) {
  const kindAt = await loadKinds(z, x, y);
  return new Uint16Array(TILE_SIZE ** 2).map((_, i) => {
    const { own, snow } = kindAt(i);
    const rounding = ROUNDING[((i / TILE_SIZE) & 3) * 4 + (i & 3)];
    const [red, green, blue] = [16, 8, 0].map((shift) => Math.floor(((own >> shift) & 0xff) / 17 + rounding));
    return (red << 12) | (green << 8) | (blue << 4) | (snow ? 15 : 7);
  });
}
