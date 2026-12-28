import { addProtocol } from "maplibre-gl";
import { ESRI_PHOTOS } from "../data/sources.ts";

/** Width of a photo, in pixels. */
const PHOTO = 256;
/** How many zooms finer the photos of a tile are. */
const DETAIL = 1;
const FINEST = 19;

/** Address of the photos for the map, joined into larger tiles: the map slows down with many small ones. */
export const PHOTO_TILES = "photo://{z}/{x}/{y}";
export const PHOTO_ZOOM = FINEST - DETAIL;

async function load(z: number, x: number, y: number, signal: AbortSignal) {
  const response = await fetch(ESRI_PHOTOS.replace("{z}", String(z)).replace("{x}", String(x)).replace("{y}", String(y)), { signal });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`Photos answered ${response.status}`);
  return createImageBitmap(await response.blob());
}

addProtocol("photo", async ({ url }, { signal }) => {
  const [z, x, y] = url.slice("photo://".length).split("/").map(Number);
  const span = 2 ** DETAIL;
  const parts = await Promise.all(Array.from({ length: span * span }, (_, i) =>
    load(z + DETAIL, x * span + (i % span), y * span + Math.floor(i / span), signal)));
  const coarse = parts.includes(null) ? await load(z, x, y, signal) : null;
  // MapLibre then keeps showing the coarser tile.
  if (!coarse && parts.every((part) => !part)) throw Object.assign(new Error(`No photo at ${url}`), { status: 404 });
  const canvas = new OffscreenCanvas(PHOTO * span, PHOTO * span);
  const context = canvas.getContext("2d", { alpha: false })!;
  if (coarse) context.drawImage(coarse, 0, 0, canvas.width, canvas.height);
  parts.forEach((part, i) => part && context.drawImage(part, (i % span) * PHOTO, Math.floor(i / span) * PHOTO));
  return { data: canvas.transferToImageBitmap() };
});
