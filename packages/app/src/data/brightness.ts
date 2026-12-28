/** Side of the pictures of brightness, in pixels. */
export const BRIGHTNESS_SIZE = 256;

/** Square root of the light in each pixel of a picture, from 1 to 255. Nothing is quite black, as 0 means that nothing is known. */
export function readBrightness(picture: CanvasImageSource, size: number) {
  const context = new OffscreenCanvas(size, size).getContext("2d", { alpha: false, willReadFrequently: true })!;
  context.imageSmoothingQuality = "high";
  context.drawImage(picture, 0, 0, size, size);
  const { data } = context.getImageData(0, 0, size, size);
  return Uint8Array.from({ length: size * size }, (_, i) =>
    Math.max(1, Math.sqrt(0.21 * LIGHT[data[i * 4]] + 0.72 * LIGHT[data[i * 4 + 1]] + 0.07 * LIGHT[data[i * 4 + 2]]) * 255));
}

const LIGHT = Float32Array.from({ length: 256 }, (_, value) => (value / 255) ** 2.2);
