import { open } from "./pixels.ts";
import url from "./pixels.wasm?url";

export { toneOf } from "./pixels.ts";

/** The same file for any processor, compiled by the browser. */
export const pixels = WebAssembly.instantiateStreaming(fetch(url)).then(({ instance }) => open(instance));
