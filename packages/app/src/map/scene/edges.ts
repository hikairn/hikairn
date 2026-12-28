/**
 * Smooths the steps of outlines, and sharpens the rest: the detail of the ground is already the mean of what each pixel holds. The steps are found as in FXAA 3.11 by Timothy Lottes (NVIDIA, 2011):
 * it follows an edge to both of its ends, which tells how much of the pixel is on the other side.
 */
export const edgesShader = `
uniform highp sampler2D u_depths;
uniform float u_depthRange;
uniform vec2 u_ahead;

/** Inverse of the distance ahead of the eye. It changes evenly along any flat slope. */
float nearnessAt(vec2 place) { return dot(u_ahead, vec2(min(textureLod(u_depths, place, 0.0).r / u_depthRange, 1.0) * 2.0 - 1.0, 1.0)); }

/** Whether something ends at a pixel, in front of what is further. */
bool outlineAt(vec2 place, vec2 pixel) {
  float own = nearnessAt(place);
  float across = nearnessAt(place - vec2(pixel.x, 0.0)) + nearnessAt(place + vec2(pixel.x, 0.0)) - 2.0 * own;
  float upwards = nearnessAt(place - vec2(0.0, pixel.y)) + nearnessAt(place + vec2(0.0, pixel.y)) - 2.0 * own;
  return max(abs(across), abs(upwards)) > 0.01 * own;
}

float brightnessAt(sampler2D picture, vec2 place) { return dot(textureLod(picture, place, 0.0).rgb, vec3(0.299, 0.587, 0.114)); }

vec3 smoothAt(sampler2D picture, vec2 place) {
  const float LEAST = 0.03;
  const float LEAST_SHARE = 0.125;
  const float FINE = 0.75;
  vec2 pixel = 1.0 / vec2(textureSize(picture, 0));
  if (!outlineAt(place, pixel)) return sharpAt(picture, ivec2(gl_FragCoord.xy));
  float around[9];
  float low = 1.0, high = 0.0;
  for (int i = 0; i < 9; i++) {
    around[i] = brightnessAt(picture, place + vec2(i % 3 - 1, i / 3 - 1) * pixel);
    // Only the closest neighbours make an edge.
    if (i % 2 == 1 || i == 4) { low = min(low, around[i]); high = max(high, around[i]); }
  }
  float range = high - low;
  if (range < max(LEAST, LEAST_SHARE * high)) return sharpAt(picture, ivec2(gl_FragCoord.xy));

  float own = around[4];
  float across = 2.0 * abs(around[1] + around[7] - 2.0 * own) + abs(around[0] + around[6] - 2.0 * around[3]) + abs(around[2] + around[8] - 2.0 * around[5]);
  float upwards = 2.0 * abs(around[3] + around[5] - 2.0 * own) + abs(around[0] + around[2] - 2.0 * around[1]) + abs(around[6] + around[8] - 2.0 * around[7]);
  bool lying = across >= upwards;
  float before = lying ? around[1] : around[3];
  float after = lying ? around[7] : around[5];
  bool first = abs(before - own) >= abs(after - own);
  vec2 over = (lying ? vec2(0.0, pixel.y) : vec2(pixel.x, 0.0)) * (first ? -1.0 : 1.0);
  vec2 along = lying ? vec2(pixel.x, 0.0) : vec2(0.0, pixel.y);
  float middle = 0.5 * (own + (first ? before : after));
  float steep = 0.25 * max(abs(before - own), abs(after - own));

  const float STEPS[8] = float[](1.0, 1.0, 1.0, 1.5, 2.0, 2.0, 4.0, 8.0);
  vec2 lengths = vec2(0.0);
  vec2 ends = vec2(0.0);
  for (int side = 0; side < 2; side++) {
    for (int i = 0; i < 8; i++) {
      lengths[side] += STEPS[i];
      ends[side] = brightnessAt(picture, place + 0.5 * over + along * lengths[side] * (side == 0 ? -1.0 : 1.0)) - middle;
      if (abs(ends[side]) >= steep) break;
    }
  }
  bool closer = lengths.x < lengths.y;
  float shift = ((closer ? ends.x : ends.y) < 0.0) != (own < middle) ? 0.5 - min(lengths.x, lengths.y) / (lengths.x + lengths.y) : 0.0;

  // A lone point is finer than a pixel, so it takes some of what is around.
  float mean = (2.0 * (around[1] + around[3] + around[5] + around[7]) + around[0] + around[2] + around[6] + around[8]) / 12.0;
  float lone = smoothstep(0.0, 1.0, abs(mean - own) / range);
  return textureLod(picture, place + over * max(shift, FINE * lone * lone), 0.0).rgb;
}`;
