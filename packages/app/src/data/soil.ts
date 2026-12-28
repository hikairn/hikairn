import { COVER_SIZE, SOIL_ZOOM } from "@rando/scene/source";
import { once } from "./fetch.ts";
import { loadPicture } from "./picture.ts";
import { COVER_TILES, tileUrl } from "./sources.ts";

interface Kind {
  /** Colour that stands for it in the tiles. */
  seen: number;
  /** Colour of the real ground in full light. */
  own: number;
  /** Whether trees may grow there, then whether they do. */
  trees: boolean;
  wooded?: boolean;
}

/** All that ESA WorldCover tells apart. */
const KINDS = {
  wood: { seen: 0x006400, own: 0x434e39, trees: true, wooded: true },
  shrubs: { seen: 0xffbb22, own: 0x6d7053, trees: true },
  grass: { seen: 0xffff4c, own: 0x7b8059, trees: true },
  crops: { seen: 0xf096ff, own: 0x98916a, trees: true },
  town: { seen: 0xfa0000, own: 0x9a958b, trees: true },
  bare: { seen: 0xb4b4b4, own: 0x9b9386, trees: false },
  ice: { seen: 0xf0f0f0, own: 0xeff3f7, trees: false },
  water: { seen: 0x0064c8, own: 0x7d8677, trees: false },
  marsh: { seen: 0x0096a0, own: 0x676e51, trees: true },
  mangrove: { seen: 0x00cf75, own: 0x434e39, trees: true, wooded: true },
  moss: { seen: 0xfae6a0, own: 0x85835f, trees: false },
} satisfies Record<string, Kind>;
const kinds = new Map<number, Kind>(Object.values(KINDS).map((kind) => [kind.seen, kind]));

/** Pictures of the last tiles, 256 kB each, as the colours of a place and its trees both need them. */
const pictureOf = once((z: number, x: number, y: number) => loadPicture(tileUrl(COVER_TILES, z, x, y)), 32);

/** What covers each pixel of a tile of `COVER_SIZE`. The source only leaves out the open sea and Antarctica. */
export async function loadKinds(z: number, x: number, y: number) {
  const up = Math.max(z - SOIL_ZOOM, 0);
  const picture = await pictureOf(z - up, x >> up, y >> up);
  if (!picture) return () => KINDS.ice;
  const pixels = new Uint32Array(picture.data.buffer);
  const [left, top] = [x, y].map((place) => (place & (2 ** up - 1)) * (COVER_SIZE >> up));
  return (column: number, row: number): Kind => {
    // The first byte is red.
    const seen = pixels[(top + (row >> up)) * COVER_SIZE + left + (column >> up)];
    return kinds.get(((seen & 0xff) << 16) | (seen & 0xff00) | ((seen >> 16) & 0xff)) ?? KINDS.ice;
  };
}

/** Colours of the ground of a tile, as opaque pixels. */
export async function loadSoil(z: number, x: number, y: number) {
  const kindAt = await loadKinds(z, x, y);
  const colours = new Uint8Array(COVER_SIZE ** 2 * 4);
  for (let i = 0; i < COVER_SIZE ** 2; i++) {
    const { own } = kindAt(i % COVER_SIZE, Math.floor(i / COVER_SIZE));
    colours.set([own >> 16, (own >> 8) & 0xff, own & 0xff, 0xff], i * 4);
  }
  return colours;
}
