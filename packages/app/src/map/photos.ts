import { wrap } from "comlink";
import { addProtocol } from "maplibre-gl";
import type { PhotoApi } from "../data/photos.ts";

const worker = wrap<PhotoApi>(new Worker(new URL("../data/photos.ts", import.meta.url), { type: "module" }));

/** Address of the photos for the map, which are put together away from the page. */
export const PHOTO_TILES = "photo://{z}/{x}/{y}";

addProtocol("photo", async ({ url }) => {
  const [z, x, y] = url.slice("photo://".length).split("/").map(Number);
  const data = await worker.photo(z, x, y);
  // MapLibre then keeps showing the coarser tile.
  if (!data) throw Object.assign(new Error(`No photo at ${url}`), { status: 404 });
  return { data };
});
