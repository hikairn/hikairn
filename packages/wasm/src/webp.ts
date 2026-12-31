import url from "../dist/webp.wasm?url";

/** What `webp/heights.c` exports. Places in the memory are in bytes. */
interface Exports extends WebAssembly.Exports {
  memory: WebAssembly.Memory;
  _initialize(): void;
  malloc(bytes: number): number;
  free(at: number): void;
  heights(file: number, size: number, colors: number, count: number): number;
  lowest(): number;
  highest(): number;
}

/** What the code asks of its host: nothing of use here. */
export const HOST = { env: { emscripten_notify_memory_growth() {} } };

/** Loads the decoder. */
export const openHeights = async (count: number) =>
  readerOf((await WebAssembly.instantiateStreaming(fetch(url), HOST)).instance, count);

/** Reads Terrarium pictures of so many pixels as heights in meters, with the lowest and the highest. */
export function readerOf(instance: WebAssembly.Instance, count: number) {
  const code = instance.exports as Exports;
  code._initialize();
  const to = code.malloc(4 * count);
  return (file: ArrayBuffer) => {
    const from = code.malloc(file.byteLength);
    new Uint8Array(code.memory.buffer).set(new Uint8Array(file), from);
    const done = code.heights(from, file.byteLength, to, count);
    code.free(from);
    if (!done) throw new Error("This picture has no heights.");
    return {
      heights: new Float32Array(code.memory.buffer, to, count).slice(),
      low: code.lowest(),
      high: code.highest(),
    };
  };
}
