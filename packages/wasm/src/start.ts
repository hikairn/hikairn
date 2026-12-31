import code from "./code.ts";

/** What `assembly/index.ts` exports. Places in the memory are in bytes. */
interface Exports extends WebAssembly.Exports {
  memory: WebAssembly.Memory;
  start(): number;
  red(pixels: number, to: number, count: number): void;
  heights(pixels: number, count: number): void;
  low: WebAssembly.Global<"f32">;
  high: WebAssembly.Global<"f32">;
  tones(
    pixels: number,
    gains: number,
    row: number,
    size: number,
    across: number,
    faint: number,
  ): void;
  setRules(first: number, second: number, third: number, last: number, friction: number): void;
  addTile(): number;
  clearFalls(tile: number): void;
  forgetTiles(): void;
  look(fromX: number, fromY: number, toX: number, toY: number, reach: number, pixel: number): void;
  left: WebAssembly.Global<"i32">;
  right: WebAssembly.Global<"i32">;
  mapped: WebAssembly.Global<"i32">;
  known: WebAssembly.Global<"i32">;
}

/** Compiled once, by the first one who needs it. */
let compiled: WebAssembly.Module | undefined;

/**
 * The compiled code with a memory of its own. `tileAt` tells where it finds a tile of relief, or 0
 * when there is none.
 */
export function start(tileAt: (column: number, row: number) => number = () => 0) {
  compiled ??= new WebAssembly.Module(
    Uint8Array.from(atob(code), (letter) => letter.charCodeAt(0)),
  );
  return new WebAssembly.Instance(compiled, { env: { tileAt } }).exports as Exports;
}
