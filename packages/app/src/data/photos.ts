import { type Remote, wrap } from "comlink";
import type { PhotoApi } from "./photo.worker.ts";
import type { PhotoSun } from "./photoSun.ts";
import type { PhotoSunApi } from "./photoSun.worker.ts";

// Drawn maps do without photos, so these only start with the first one. Finding the sun takes longer, and must not keep photos waiting.
let drawing: Remote<PhotoApi> | undefined;
let suns: Remote<PhotoSunApi> | undefined;
const drawer = () => (drawing ??= wrap<PhotoApi>(new Worker(new URL("./photo.worker.ts", import.meta.url), { type: "module" })));
const sunFinder = () => (suns ??= wrap<PhotoSunApi>(new Worker(new URL("./photoSun.worker.ts", import.meta.url), { type: "module" })));

type Follower = (z: number, x: number, y: number) => void;
const followers = new Set<Follower>();
/** Calls back each time that a photo was drawn for the map. */
export const followPhotos = (follower: Follower) => void followers.add(follower);

let last = 0;
/** The photo of a tile, or `null` where there is none this fine. */
export async function drawPhoto(z: number, x: number, y: number, signal: AbortSignal) {
  const id = last++;
  signal.addEventListener("abort", () => drawer().stop(id));
  const photo = await drawer().draw(id, z, x, y);
  if (photo) for (const follower of followers) follower(z, x, y);
  return photo;
}

/** A photo that the map shows, for its light to be taken out. */
export interface ShownPhoto {
  /** Zoom of the photo, which may be coarser than the place it was asked for. */
  zoom: number;
  brightness: Uint8Array;
  sun: PhotoSun;
}

/** What the map shows of a place, or `null` as long as it shows nothing there. */
export async function shownPhoto(z: number, x: number, y: number): Promise<ShownPhoto | null> {
  const found = await drawer().brightness(z, x, y);
  if (!found) return null;
  const finer = 2 ** (found.zoom - z);
  return { ...found, sun: await sunFinder()(found.zoom, Math.floor(x * finer), Math.floor(y * finer)) };
}
