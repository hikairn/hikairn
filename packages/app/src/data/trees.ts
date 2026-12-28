import { COVER_SIZE } from "@rando/scene/source";
import { BaseClient, type BlockedSourceOptions, fromCustomClient, type RemoteSourceOptions } from "geotiff";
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
const BLOCKS: RemoteSourceOptions & BlockedSourceOptions = { blockSize: 2 ** 17, cacheSize: 64 };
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

/** Reads parts of a file past the cache of the browser, which would wait for each part before it asks for the next. */
class FileParts extends BaseClient {
  /** Whether the server has no such file, which the library does not tell from a failure. */
  missing = false;

  override async request(options?: RequestInit) {
    const response = await find(this.url, { ...options, cache: "no-store" });
    this.missing = !response;
    if (!response) throw new Error("No such file");
    return {
      ok: response.ok, status: response.status,
      getHeader: (name: string) => response.headers.get(name) ?? undefined,
      getData: () => response.arrayBuffer(),
    };
  }
}

/** Pictures of a file from the finest to the coarsest, or `null` where there is only sea. */
const open = once(async (x: number, y: number) => {
  const parts = new FileParts(TREE_HEIGHTS.replace("{quarters}", quartersTo(FILE_ZOOM, x, y)));
  const file = await fromCustomClient(parts, BLOCKS).catch((error) => {
    if (parts.missing) return null;
    throw error;
  });
  if (!file) return null;
  const all = await Promise.all(Array.from({ length: await file.getImageCount() }, (_, i) => file.getImage(i)));
  // Each size comes twice: the heights, then where clouds were.
  return new Map(all.reverse().map((picture) => [picture.getWidth(), picture]));
});

/** Height in metres of the highest tree in each pixel of a tile of `COVER_SIZE`, 0 for none, or `null` where nobody measured them. */
export async function loadTrees(z: number, x: number, y: number) {
  if (z < FILE_ZOOM) return null;
  const across = 2 ** (z - FILE_ZOOM);
  const pictures = await open(Math.floor(x / across), Math.floor(y / across));
  const picture = pictures?.get(READ * across);
  if (!picture) return null;
  const [left, top] = [(x % across) * READ, (y % across) * READ];
  const [heights] = (await picture.readRasters({ window: [left, top, left + READ, top + READ] })) as unknown as [Uint8Array];
  const step = READ / COVER_SIZE;
  const highest = new Uint8Array(COVER_SIZE * COVER_SIZE);
  for (let i = 0; i < heights.length; i++) {
    const at = Math.floor(i / READ / step) * COVER_SIZE + Math.floor((i % READ) / step);
    if (heights[i] !== UNKNOWN && heights[i] > highest[at]) highest[at] = heights[i];
  }
  return highest.map(trueHeight);
}
