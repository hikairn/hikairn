const END = "7777";

/**
 * Numbers of a GRIB file that holds a single field, as plain numbers of four bytes. ecCodes turns
 * any other packing into this one. https://codes.ecmwf.int/grib/format/grib2/
 */
export function readField(file: Uint8Array) {
  const view = new DataView(file.buffer, file.byteOffset, file.byteLength);
  let count = 0;
  // Each section says how long it is and which one it is. The first one is always as long.
  for (let at = 16; at + END.length < file.length; at += view.getUint32(at)) {
    const section = view.getUint8(at + 4);
    if (section === 3) count = view.getUint32(at + 6);
    if (section === 5 && view.getUint16(at + 9) !== 4) throw new Error("Numbers are still packed.");
    if (section !== 7) continue;
    if (view.getUint32(at) !== 5 + 4 * count) throw new Error("Some numbers are missing.");
    return new Float32Array(count).map((_, i) => view.getFloat32(at + 5 + 4 * i));
  }
  throw new Error("No numbers in this file.");
}
