import { find } from "./fetch.ts";

/** Read by the browser beside its caller, which can go on meanwhile. */
async function read(data: ArrayBuffer) {
  const decoder = new ImageDecoder({ data, type: "image/webp", colorSpaceConversion: "none" });
  try {
    const { image } = await decoder.decode();
    const pixels = new Uint8Array(image.allocationSize({ format: "RGBA" }));
    await image.copyTo(pixels, { format: "RGBA" });
    image.close();
    return pixels;
  } finally {
    decoder.close();
  }
}

/** For browsers without such a reader. It is only loaded there. */
const readSlowly = async (data: ArrayBuffer) => (await (await import("@jsquash/webp/decode.js")).default(data)).data;

/** Exact pixels of a WebP picture, or `null` when there is none. Read through a canvas, some browsers change a few of them against tracking. */
export async function loadPicture(url: string) {
  const response = await find(url);
  return response && (typeof ImageDecoder === "undefined" ? readSlowly : read)(await response.arrayBuffer());
}
