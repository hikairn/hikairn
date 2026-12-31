import { COLUMNS, ROWS } from "./model.ts";

const END = "7777";

/**
 * Numbers of a GRIB file that holds a single field of the whole world, as plain numbers of four
 * bytes. ecCodes turns any other packing into this one. https://codes.ecmwf.int/grib/format/grib2/
 */
export function readField(file: Uint8Array) {
  const view = new DataView(file.buffer, file.byteOffset, file.byteLength);
  let numbers: Float32Array<ArrayBuffer> | undefined;
  // Each section says how long it is and which one it is. The first one is always as long.
  for (let at = 16; at + END.length < file.length; at += view.getUint32(at)) {
    const section = view.getUint8(at + 4);
    if (section === 3) {
      const grid = [30, 34].map((place) => view.getUint32(at + place));
      const [north, west] = [46, 50].map((place) => view.getInt32(at + place) / 1e6);
      if (`${grid}/${north}/${west}` !== `${COLUMNS},${ROWS}/90/180`)
        throw new Error(`Another grid: ${grid} from ${north}, ${west}`);
    }
    if (section === 5 && view.getUint16(at + 9) !== 4) throw new Error("Numbers are still packed.");
    if (section === 7) {
      numbers = new Float32Array(COLUMNS * ROWS);
      for (let i = 0; i < numbers.length; i++) numbers[i] = view.getFloat32(at + 5 + 4 * i);
    }
  }
  if (!numbers) throw new Error("No numbers in this file.");
  return numbers;
}
