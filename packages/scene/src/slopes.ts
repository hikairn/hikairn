import { groundShader, workedOutShader } from "./groundShaders.ts";
import { viewShader } from "./view.ts";

/**
 * Colours of slopes in a photo. Seen from above, a slope takes less room than it has surface, so the few pixels it has were stretched over it,
 * often in the photo itself, when it was made to match a map. They hold the right colours, but not the right details. So each place shows
 * the mean of the photo around it, over a width that follows how much it was stretched: nothing on flat ground, and a whole side of a cliff.
 */
export const slopesShader = `#version 300 es
precision highp float;
precision highp int;
in vec2 v_place;
uniform sampler2D u_colours;
uniform highp sampler2D u_depths;
uniform float u_depthRange;
uniform highp sampler2DArray u_photo;
out vec4 colour;
${groundShader}
${workedOutShader}
${viewShader}

/** Metres over which a photo is wrong where it is stretched to twice its length. */
const float WRONG = 8.0;
/** Width of a cliff in metres. Its colours come from no further. */
const float WIDEST = 40.0;
/** Metres over which the slope is that of a whole side of the mountain, and not of each rock. */
const float SIDE = 8.0;

/** Finest level that has the photo of a place, and the photo there, in linear light. */
int photoAt(vec2 place, int from, out vec3 photo) {
  for (int level = from; level < LEVELS; level++) {
    if (!within(pixelOf(place, level))) continue;
    photo = pow(textureLod(u_photo, onLevel(place, level), 0.0).rgb, vec3(2.2));
    if (photo != vec3(0.0)) return level;
  }
  photo = vec3(0.0);
  return LEVELS;
}

void main() {
  vec4 drawn = textureLod(u_colours, v_place, 0.0);
  float depth = textureLod(u_depths, v_place, 0.0).r;
  if (depth == 1.0 || drawn.a < 0.99) discard;
  Seen seen = lookAt(vec3(v_place, min(depth / u_depthRange, 1.0)) * 2.0 - 1.0);
  float fine = pixelMetres(seen.place, 0);
  float level = max(levelFrom(length(seen.path)), log2(SIDE / fine));
  vec2 tilt = tiltOf(lightIn(seen.place, clamp(int(level), 0, LEVELS - 1)));
  float stretched = 1.0 / sqrt(max(1.0 - dot(tilt, tilt), 0.03)) - 1.0;
  float wrong = WRONG * stretched * stretched;
  float around = wrong / (1.0 + wrong / WIDEST);
  vec3 found;
  int finest = photoAt(seen.place, 0, found);
  if (finest == LEVELS) discard;
  // Photos have half as many pixels as the relief. The map shows more than what is read here, unless the mean is wider than one of them.
  float share = smoothstep(1.0, 3.0, 0.5 * around / pixelMetres(seen.place, finest));
  if (share == 0.0) discard;
  int from = clamp(int(log2(around / fine) - 1.0), 0, LEVELS - 1);
  vec3 sum = vec3(0.0);
  float count = 0.0;
  for (int i = 0; i < 12; i++) {
    float turn = float(i) * 2.4;
    count += float(photoAt(seen.place + sqrt((float(i) + 0.5) / 12.0) * vec2(cos(turn), sin(turn)) * around / metresAt(seen.place), from, found) < LEVELS);
    sum += found;
  }
  if (count == 0.0) discard;
  colour = vec4(pow(mix(pow(drawn.rgb, vec3(2.2)), sum / count, share), vec3(1.0 / 2.2)), drawn.a);
}`;
