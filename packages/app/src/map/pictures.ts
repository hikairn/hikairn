import { wrap } from "comlink";
import type { AddProtocolAction } from "maplibre-gl";
import type { PhotoApi } from "../data/photo.worker.ts";
import { reliefPicture } from "../data/workshop.ts";

/** Addresses of the satellite pictures, whose tones are made even here, and of those that hold the relief. */
export const PHOTOS = "photo://{z}/{x}/{y}";
export const RELIEF = "relief://{z}/{x}/{y}";

/** Gets the pictures of an address from a worker. MapLibre would read them in the page, which stops it for a while. */
const fromWorker = (load: (z: number, x: number, y: number) => Promise<ImageBitmap | null>): AddProtocolAction => async ({ url }, { signal }) => {
  const [z, x, y] = url.split("://")[1].split("/").map(Number);
  const data = await load(z, x, y);
  signal.throwIfAborted();
  // MapLibre then keeps showing the coarser tile.
  if (!data) throw Object.assign(new Error(`No picture at ${url}`), { status: 404 });
  return { data };
};

let worker: ReturnType<typeof start> | undefined;
const start = () => wrap<PhotoApi>(new Worker(new URL("../data/photo.worker.ts", import.meta.url), { type: "module" }));

export const drawPhoto = fromWorker((z, x, y) => (worker ??= start()).photo(z, x, y));
export const drawRelief = fromWorker(reliefPicture);
