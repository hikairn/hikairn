#include <emscripten.h>
#include <webp/decode.h>

/** Lowest and highest of the heights that were read last, in meters. */
static float low, high;
EMSCRIPTEN_KEEPALIVE float lowest(void) { return low; }
EMSCRIPTEN_KEEPALIVE float highest(void) { return high; }

/** Reads a Terrarium picture of so many pixels as heights in meters, in the place of its colors. Says whether it could. */
EMSCRIPTEN_KEEPALIVE int heights(const uint8_t* file, size_t size, uint32_t* colors, int count) {
  int width, height;
  if (!WebPGetInfo(file, size, &width, &height) || width * height != count) return 0;
  if (!WebPDecodeRGBAInto(file, size, (uint8_t*)colors, 4 * (size_t)count, 4 * width)) return 0;
  float* meters = (float*)colors;
  float least = 1e9f, most = -1e9f;
  for (int i = 0; i < count; i++) {
    const uint32_t color = colors[i];
    // Red counts for 256 m, green for 1 m and blue for 1/256 m. Together they fit in the 24 bits of a float.
    const int steps = (color & 0xff) << 16 | (color & 0xff00) | (color >> 16 & 0xff);
    const float value = (float)steps * (1.0f / 256) - 32768;
    meters[i] = value;
    least = value < least ? value : least;
    most = value > most ? value : most;
  }
  low = least;
  high = most;
  return 1;
}
