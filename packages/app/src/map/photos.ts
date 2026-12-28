import { addProtocol } from "maplibre-gl";
import { drawPhoto } from "../data/photos.ts";

export const PHOTOS = "photo://{z}/{x}/{y}";
/** Finest zoom at which the map asks for photos. */
export const PHOTOS_ZOOM = 18;

addProtocol("photo", async ({ url }, { signal }) => {
  const [z, x, y] = url.split("://")[1].split("/").map(Number);
  const photo = await drawPhoto(z, x, y, signal);
  // MapLibre then keeps showing the coarser tile.
  if (!photo) throw Object.assign(new Error(`No photo at ${url}`), { status: 404 });
  return { data: photo };
});
