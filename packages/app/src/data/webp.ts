import { load } from "libwebp-simd";
import url from "libwebp-simd/decoder.wasm?url";

const decoder = load(url);

/** Exact pixels of a picture that holds data, which browsers could change. */
export const pixelsOf = async (file: Response) =>
  (await decoder)(new Uint8Array(await file.arrayBuffer())).data;
