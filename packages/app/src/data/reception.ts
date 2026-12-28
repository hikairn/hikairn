import { wrap } from "comlink";
import pLimit from "p-limit";
import type { ReceptionApi } from "./reception.worker.ts";

/** Work done at once. The page and the relief need the other cores. */
const WORKERS = 2;
const workers = Array.from({ length: WORKERS }, () => {
  let worker: ReturnType<typeof wrap<ReceptionApi>> | undefined;
  // Nobody pays for it until it is asked for.
  const start = () => (worker ??= wrap<ReceptionApi>(new Worker(new URL("./reception.worker.ts", import.meta.url), { type: "module" })));
  return { start, queue: pLimit(1) };
});

/** Draws the reception in a tile, unless it has gone out of view before its turn. */
export function drawReception(z: number, x: number, y: number, colours: readonly (readonly number[])[], { signal }: AbortController) {
  const { start, queue } = workers[(x + y) % WORKERS];
  return queue(() => {
    signal.throwIfAborted();
    return start().draw(z, x, y, colours);
  });
}
