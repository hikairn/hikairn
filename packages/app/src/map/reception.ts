import { wrap } from "comlink";
import type { AddProtocolAction } from "maplibre-gl";
import type { ReceptionApi } from "../data/reception.worker.ts";

/** Address of the pictures of the phone reception, which are worked out here, when they are asked for. */
export const RECEPTION_TILES = "reception://{z}/{x}/{y}";

let worker: ReturnType<typeof start> | undefined;
const start = () => wrap<ReceptionApi>(new Worker(new URL("../data/reception.worker.ts", import.meta.url), { type: "module" }));

export const drawReception: AddProtocolAction = async ({ url }, { signal }) => {
  const [z, x, y] = url.split("/").slice(-3).map(Number);
  worker ??= start();
  const picture = await worker.paint(z, x, y);
  signal.throwIfAborted();
  return { data: picture ?? (await createImageBitmap(new ImageData(1, 1))) };
};
