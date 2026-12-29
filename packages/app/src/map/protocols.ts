import { ZOOM as RECEPTION_ZOOM, SIZE as RECEPTION_SIZE } from "@rando/coverage";
import { type Remote, wrap } from "comlink";
import { addProtocol, type RasterSourceSpecification, type VectorSourceSpecification } from "maplibre-gl";
import pLimit from "p-limit";
import type { LightApi } from "../data/light.worker.ts";
import type { PhotoApi } from "../data/photo.worker.ts";
import { rating } from "../data/rating.ts";
import type { ReceptionApi } from "../data/reception.worker.ts";
import { LAST_ZOOM } from "../data/sources.ts";
import { TRAIL_ZOOM } from "../store.ts";

/** Workers that share the light. One core stays free for the page. */
const LIGHTERS = Math.min(3, Math.max(1, navigator.hardwareConcurrency - 1));

type Answer = (z: number, x: number, y: number, more: number) => Promise<ImageBitmap | Uint8Array | null>;

/** Lets the map ask for tiles that are worked out here, in the background. */
function serve(name: string, answer: Answer) {
  addProtocol(name, async ({ url }, { signal }) => {
    const [z, x, y, more] = url.split("://")[1].split("/").map(Number);
    const data = await answer(z, x, y, more);
    signal.throwIfAborted();
    // The map then keeps showing the coarser tile.
    if (!data) throw Object.assign(new Error(`Nothing at ${url}`), { status: 404 });
    return { data };
  });
}

/** Starts a worker the first time that it is needed. */
function lazy<Api>(start: () => Worker) {
  let worker: Remote<Api> | undefined;
  return () => (worker ??= wrap<Api>(start()));
}

const lighters = Array.from({ length: LIGHTERS }, () => ({
  // One tile at a time, so that those no longer wanted are given up before they start.
  queue: pLimit(1), worker: lazy<LightApi>(() => new Worker(new URL("../data/light.worker.ts", import.meta.url), { type: "module" })),
}));
addProtocol("light", async ({ url }, { signal }) => {
  const [z, x, y, moment] = url.split("://")[1].split("/").map(Number);
  // Tiles that share a wider one go to the same worker, which remembers it.
  const { queue, worker } = lighters[((x >> 2) + (y >> 2)) % LIGHTERS];
  const data = await queue(() => {
    signal.throwIfAborted();
    return worker().light(z, x, y, moment || null);
  });
  if (!data) throw Object.assign(new Error(`No relief at ${url}`), { status: 404 });
  return { data };
});

const photos = lazy<PhotoApi>(() => new Worker(new URL("../data/photo.worker.ts", import.meta.url), { type: "module" }));
serve("photo", (z, x, y) => photos().photo(z, x, y));

const reception = lazy<ReceptionApi>(() => new Worker(new URL("../data/reception.worker.ts", import.meta.url), { type: "module" }));
serve("reception", (_, x, y) => reception().paint(x, y));

serve("trails", (z, x, y) => rating.trailTile(z, x, y));

/** Addresses of the light at a time, or of the usual one. */
export const lightTiles = (moment: number | null) => [`light://{z}/{x}/{y}/${moment ?? 0}`];

/** Satellite pictures, whose tones are made even here. */
export const photoSource: RasterSourceSpecification = { type: "raster", tiles: ["photo://{z}/{x}/{y}"], tileSize: 512, maxzoom: 13 };
/** Where phones find a network. It is worked out when it is asked for. */
export const receptionSource: RasterSourceSpecification = { type: "raster", tiles: ["reception://{z}/{x}/{y}"], tileSize: RECEPTION_SIZE, minzoom: RECEPTION_ZOOM, maxzoom: RECEPTION_ZOOM };
/** Trails with their ratings. */
export const trailSource: VectorSourceSpecification = { type: "vector", tiles: ["trails://{z}/{x}/{y}"], minzoom: TRAIL_ZOOM, maxzoom: LAST_ZOOM };
