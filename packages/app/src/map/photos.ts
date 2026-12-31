import { wrap } from "comlink";
import type { AddProtocolAction } from "maplibre-gl";
import type { PhotoApi } from "../data/photo.worker.ts";

/** Addresses of the satellite pictures, whose tones are made even here. */
export const PHOTOS = "photo://{z}/{x}/{y}";

let worker: ReturnType<typeof start> | undefined;
const start = () =>
  wrap<PhotoApi>(
    new Worker(new URL("../data/photo.worker.ts", import.meta.url), { type: "module" }),
  );

/**
 * Gets the pictures of an address from a worker. MapLibre would read them in the page, which stops
 * it for a while.
 */
export const drawPhoto: AddProtocolAction = async ({ url }, { signal }) => {
  const [z, x, y] = url.split("://")[1].split("/").map(Number);
  const data = await (worker ??= start()).photo(z, x, y);
  signal.throwIfAborted();
  // MapLibre then keeps showing the coarser tile.
  if (!data) throw Object.assign(new Error(`No picture at ${url}`), { status: 404 });
  return { data };
};
