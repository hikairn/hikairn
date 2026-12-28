import { wrap } from "comlink";
import { addProtocol } from "maplibre-gl";
import type { GroundApi } from "../data/ground.ts";

const ground = wrap<GroundApi>(new Worker(new URL("../data/ground.ts", import.meta.url), { type: "module" }));

/** Addresses for the map of what the page prepares itself. */
export const RELIEF = "relief://{z}/{x}/{y}";
export const CONTOURS = "contours://{z}/{x}/{y}";

const placeOf = (url: string) => url.split("://")[1].split("/").map(Number) as [z: number, x: number, y: number];

addProtocol("relief", async ({ url }) => {
  const data = await ground.relief(...placeOf(url));
  // MapLibre then keeps showing the coarser tile.
  if (!data) throw Object.assign(new Error(`No relief at ${url}`), { status: 404 });
  return { data };
});

addProtocol("contours", async ({ url }) => ({ data: await ground.contours(...placeOf(url)) }));
