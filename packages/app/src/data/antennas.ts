import { VectorTile } from "@mapbox/vector-tile";
import { TILE_SIZE } from "@rando/engine";
import { PbfReader } from "pbf";
import { FetchSource, PMTiles, type Source } from "pmtiles";
import { once } from "./fetch.ts";
import { ANTENNA_FILE } from "./sources.ts";

/** Zoom of the tiles that hold every antenna: the others leave some out. */
const EVERY = 14;
/** Bytes read at once. Neighbours are side by side in the file, so a few requests give hundreds of tiles. */
const BLOCK = 2 ** 16;
/** Antennas are placed from where phones heard them, about 800 m off the real ones in the Alps. Closer than this many pixels, they count as one. */
const TOGETHER = 16;

/** Reads the file by whole blocks, and remembers the last ones. */
function byBlocks(source: Source): Source {
  const read = once(async (block: number) => new Uint8Array((await source.getBytes(block * BLOCK, BLOCK)).data), 64);
  return {
    getKey: () => source.getKey(),
    async getBytes(offset, length) {
      const first = Math.floor(offset / BLOCK);
      const blocks = await Promise.all(Array.from({ length: Math.ceil((offset + length) / BLOCK) - first }, (_, i) => read(first + i)));
      const bytes = new Uint8Array(await new Blob(blocks).arrayBuffer());
      return { data: bytes.slice(offset - first * BLOCK, offset - first * BLOCK + length).buffer };
    },
  };
}

const file = new PMTiles(byBlocks(new FetchSource(ANTENNA_FILE)));

/** Places of the antennas in a tile of a zoom up to `EVERY`, in pixels from its corner. */
export async function loadAntennas(z: number, x: number, y: number) {
  const across = 2 ** (EVERY - z);
  const places = new Map<number, { column: number; row: number; count: number }>();
  await Promise.all(Array.from({ length: across * across }, async (_, i) => {
    const [aside, below] = [i % across, Math.floor(i / across)];
    const tile = await file.getZxy(EVERY, x * across + aside, y * across + below);
    if (!tile) return;
    for (const layer of Object.values(new VectorTile(new PbfReader(new Uint8Array(tile.data))).layers)) {
      const scale = TILE_SIZE / across / layer.extent;
      for (let k = 0; k < layer.length; k++) {
        const [[point]] = layer.feature(k).loadGeometry();
        const [column, row] = [aside * layer.extent + point.x, below * layer.extent + point.y].map((place) => place * scale);
        const key = Math.floor(row / TOGETHER) * TILE_SIZE + Math.floor(column / TOGETHER);
        const place = places.get(key) ?? { column: 0, row: 0, count: 0 };
        places.set(key, { column: place.column + column, row: place.row + row, count: place.count + 1 });
      }
    }
  }));
  return [...places.values()].map(({ column, row, count }) => [column / count, row / count] as const);
}
