import decodeWebp from "@jsquash/webp/decode.js";

/** Exact pixels of a WebP picture. Read through a canvas, some browsers change a few of them against tracking. */
export const readPicture = async (response: Response) => decodeWebp(await response.arrayBuffer());

export async function loadPicture(url: string) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Picture answered ${response.status}`);
  return readPicture(response);
}
