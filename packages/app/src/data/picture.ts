import decodeWebp from "@jsquash/webp/decode.js";
import { find } from "./fetch.ts";

/** Exact pixels of a WebP picture, or `null` when there is none. Read through a canvas, some browsers change a few of them against tracking. */
export async function loadPicture(url: string, options?: RequestInit) {
  const response = await find(url, options);
  return response && decodeWebp(await response.arrayBuffer());
}
