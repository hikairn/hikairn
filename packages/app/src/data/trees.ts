import { type BlockedSourceOptions, fromUrl, type RemoteSourceOptions } from "geotiff";
import { find, once } from "./fetch.ts";
import { TREE_HEIGHTS } from "./sources.ts";

/** Zoom of the tile that each file covers. Seen from further, single trees do not matter. */
const FILE_ZOOM = 10;
/** Pixels read across a tile, which is one block of the file. */
const READ = 512;
/**
 * Files are read by blocks of this many bytes, which hold the whole table of what is inside. Asked for entry by entry, that table alone
 * takes ten seconds. The last blocks are remembered, as close tiles share them.
 */
const BLOCKS: RemoteSourceOptions & BlockedSourceOptions = { blockSize: 2 ** 17, cacheSize: 16 };
/** Height given where clouds hid the ground. */
const UNKNOWN = 255;

/**
 * True height of the top of a tree, in metres. The map sees trees too low, by about this much on six woods measured by laser.
 * What it sees under 2 m is grass or bushes.
 */
const trueHeight = (seen: number) => (seen < 2 ? 0 : 3 + 1.25 * seen);

/** Files are named by the quarters of the world that lead to them. */
const quartersTo = (zoom: number, x: number, y: number) =>
  Array.from({ length: zoom }, (_, i) => ((x >> (zoom - 1 - i)) & 1) + 2 * ((y >> (zoom - 1 - i)) & 1)).join("");

/** Pictures of a file from the finest to the coarsest, or `null` where there is only sea. */
const open = once(async (x: number, y: number) => {
  const url = TREE_HEIGHTS.replace("{quarters}", quartersTo(FILE_ZOOM, x, y));
  // Both at once, as the library does not tell a file that is not there from a failure.
  const [exists, file] = await Promise.all([find(url, { method: "HEAD" }), fromUrl(url, BLOCKS).catch(() => null)]);
  if (!exists) return null;
  if (!file) throw new Error("The heights of trees did not answer");
  const all = await Promise.all(Array.from({ length: await file.getImageCount() }, (_, i) => file.getImage(i)));
  // Each size comes twice: the heights, then where clouds were.
  return new Map(all.reverse().map((picture) => [picture.getWidth(), picture]));
});

/** Height in metres of the highest tree in each pixel of a tile, 0 for none, or `null` where nobody measured them. */
export async function loadTrees(z: number, x: number, y: number, size: number) {
  if (z < FILE_ZOOM) return null;
  const across = 2 ** (z - FILE_ZOOM);
  const pictures = await open(Math.floor(x / across), Math.floor(y / across));
  const picture = pictures?.get(READ * across);
  if (!picture) return null;
  const [left, top] = [(x % across) * READ, (y % across) * READ];
  const [heights] = (await picture.readRasters({ window: [left, top, left + READ, top + READ] })) as unknown as [Uint8Array];
  const step = READ / size;
  const highest = new Uint8Array(size * size);
  for (let i = 0; i < heights.length; i++) {
    const at = Math.floor(i / READ / step) * size + Math.floor((i % READ) / step);
    if (heights[i] !== UNKNOWN && heights[i] > highest[at]) highest[at] = heights[i];
  }
  return highest.map(trueHeight);
}
