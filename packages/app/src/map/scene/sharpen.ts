/**
 * Contrast adaptive sharpening of AMD FidelityFX (MIT licence), from https://github.com/GPUOpen-Effects/FidelityFX-CAS.
 * It brings out the detail of soft places and leaves alone those already sharp.
 */
export const sharpenShader = `
/** From 0 to 1. */
const float SHARPNESS = 0.0;

vec3 sharpAt(sampler2D picture, ivec2 pixel) {
  ivec2 last = textureSize(picture, 0) - 1;
  vec3 around[9];
  for (int i = 0; i < 9; i++) around[i] = texelFetch(picture, clamp(pixel + ivec2(i % 3, i / 3) - 1, ivec2(0), last), 0).rgb;
  vec3 low = min(min(min(around[1], around[3]), min(around[5], around[7])), around[4]);
  vec3 high = max(max(max(around[1], around[3]), max(around[5], around[7])), around[4]);
  low += min(low, min(min(around[0], around[2]), min(around[6], around[8])));
  high += max(high, max(max(around[0], around[2]), max(around[6], around[8])));
  vec3 weight = -sqrt(clamp(min(low, 2.0 - high) / max(high, 1e-4), 0.0, 1.0)) / mix(8.0, 5.0, SHARPNESS);
  return clamp(((around[1] + around[3] + around[5] + around[7]) * weight + around[4]) / (1.0 + 4.0 * weight), 0.0, 1.0);
}`;
