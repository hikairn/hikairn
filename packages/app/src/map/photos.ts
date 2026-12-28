import { addProtocol } from "maplibre-gl";
import { CLOSE_PHOTOS, WORLD_PHOTOS } from "../data/sources.ts";

/** Width of a tile, and of the photos close to the ground, in pixels. */
const TILE = 512;
const PHOTO = 256;
/** Zooms of the photos close to the ground. Their source shows another picture from further away, with other colours. */
const CLOSE = 12;
const FINEST = 19;
/** What brings the photo of the world to the colours of the close ones, measured on seven places. */
const TONE = "rgb(196 204 186)";

/** Address of the photos for the map. Those close to the ground are joined, as the map slows down with many small tiles. */
export const PHOTO_TILES = "photo://{z}/{x}/{y}";
export const PHOTO_ZOOM = FINEST - 1;

async function load(tiles: string, z: number, x: number, y: number, signal: AbortSignal) {
  const response = await fetch(tiles.replace("{z}", String(z)).replace("{x}", String(x)).replace("{y}", String(y)), { signal });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`Photos answered ${response.status}`);
  return createImageBitmap(await response.blob());
}

addProtocol("photo", async ({ url }, { signal }) => {
  const [z, x, y] = url.slice("photo://".length).split("/").map(Number);
  const canvas = new OffscreenCanvas(TILE, TILE);
  const context = canvas.getContext("2d", { alpha: false })!;
  if (z + 1 < CLOSE) {
    const world = await load(WORLD_PHOTOS, z, x, y, signal);
    if (world) context.drawImage(world, 0, 0);
    context.globalCompositeOperation = "multiply";
    context.fillStyle = TONE;
    context.fillRect(0, 0, TILE, TILE);
  } else {
    const parts = await Promise.all([0, 1, 2, 3].map((i) => load(CLOSE_PHOTOS, z + 1, x * 2 + (i % 2), y * 2 + (i >> 1), signal)));
    const coarse = parts.includes(null) ? await load(CLOSE_PHOTOS, z, x, y, signal) : null;
    // MapLibre then keeps showing the coarser tile.
    if (!coarse && parts.every((part) => !part)) throw Object.assign(new Error(`No photo at ${url}`), { status: 404 });
    if (coarse) context.drawImage(coarse, 0, 0, TILE, TILE);
    parts.forEach((part, i) => part && context.drawImage(part, (i % 2) * PHOTO, (i >> 1) * PHOTO));
  }
  return { data: canvas.transferToImageBitmap() };
});
