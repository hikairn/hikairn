/**
 * Smooths the steps of outlines, and sharpens the rest: the detail of the ground is already the mean of what each pixel holds. An outline is
 * followed to both of its ends, which tells how much of the pixel is on the other side, as in FXAA by Timothy Lottes (NVIDIA, 2011). It is
 * found from depths, as haze leaves distant ridges almost the colour of the sky behind them.
 */
export const edgesShader = `
uniform highp sampler2D u_depths;
uniform float u_depthRange;
uniform vec2 u_ahead;

/** Inverse of the distance ahead of the eye. It changes evenly along any flat slope. */
float nearnessAt(vec2 place) { return dot(u_ahead, vec2(min(textureLod(u_depths, place, 0.0).r / u_depthRange, 1.0) * 2.0 - 1.0, 1.0)); }

/** Whether something ends between a pixel and the next one: the slope on neither side leads to the other. */
bool endsAt(vec2 place, vec2 over) {
  float own = nearnessAt(place), other = nearnessAt(place + over);
  float change = other - own;
  float before = own - nearnessAt(place - over), after = nearnessAt(place + 2.0 * over) - other;
  return min(abs(change - before), abs(change - after)) > 0.01 * max(own, other);
}

struct Outline {
  /** Pixels that it goes on for, and share of this one that is on its other side. */
  float length;
  float share;
};

Outline followed(vec2 place, vec2 over, vec2 along) {
  if (!endsAt(place, over)) return Outline(0.0, 0.0);
  const int STEPS = 20;
  vec2 lengths = vec2(0.0);
  /** Whether the other side comes over this row at each end. */
  bvec2 crossed = bvec2(false);
  for (int side = 0; side < 2; side++) {
    vec2 way = side == 0 ? -along : along;
    float away = 0.0;
    for (int i = 0; i < STEPS; i++) {
      float next = away + (i < 8 ? 1.0 : i < 14 ? 2.0 : 5.0);
      vec2 there = place + way * next;
      if (!endsAt(there, over)) {
        vec2 last = place + way * away;
        float beyond = nearnessAt(there);
        crossed[side] = abs(beyond - nearnessAt(last + over)) < abs(beyond - nearnessAt(last));
        break;
      }
      away = next;
    }
    lengths[side] = away + 0.5;
  }
  float whole = lengths.x + lengths.y;
  bool closer = lengths.x < lengths.y;
  return Outline(whole, (closer ? crossed.x : crossed.y) ? 0.5 - min(lengths.x, lengths.y) / whole : 0.0);
}

float brightnessAt(sampler2D picture, vec2 place) { return dot(textureLod(picture, place, 0.0).rgb, vec3(0.299, 0.587, 0.114)); }

/** How much a pixel differs from all those around it, like a twig finer than a pixel. */
float loneAt(sampler2D picture, vec2 place, vec2 pixel) {
  float own = brightnessAt(picture, place), mean = 0.0, low = own, high = own;
  for (int i = 0; i < 9; i++) {
    if (i == 4) continue;
    float near = brightnessAt(picture, place + vec2(i % 3 - 1, i / 3 - 1) * pixel);
    mean += near * (i % 2 == 1 ? 2.0 : 1.0) / 12.0;
    low = min(low, near);
    high = max(high, near);
  }
  float lone = smoothstep(0.0, 1.0, abs(mean - own) / max(high - low, 0.03));
  return lone * lone;
}

vec3 smoothAt(sampler2D picture, vec2 place) {
  const float FINE = 0.6;
  vec2 pixel = 1.0 / vec2(textureSize(picture, 0));
  Outline longest = Outline(0.0, 0.0);
  vec2 over = vec2(0.0);
  for (int i = 0; i < 4; i++) {
    vec2 way = vec2(i == 0 ? 1.0 : i == 1 ? -1.0 : 0.0, i == 2 ? 1.0 : i == 3 ? -1.0 : 0.0) * pixel;
    Outline outline = followed(place, way, vec2(way.y * pixel.x / pixel.y, way.x * pixel.y / pixel.x));
    if (outline.length > longest.length) { longest = outline; over = way; }
  }
  if (longest.length == 0.0) return sharpAt(picture, ivec2(gl_FragCoord.xy));
  return textureLod(picture, place + over * max(longest.share, FINE * loneAt(picture, place, pixel)), 0.0).rgb;
}`;
