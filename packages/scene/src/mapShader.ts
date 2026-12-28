import { TILE_SIZE } from "@rando/engine";
import { SOIL_FINEST } from "./source.ts";

/** Reads what the map has drawn, over the ground that the scene knows. */
export const mapShader = `
uniform sampler2D u_colours;
uniform highp sampler2D u_depths;
uniform float u_depthRange;
uniform mediump sampler2DArray u_soils;
uniform vec3 u_rock;

/** Light that a colour sends back, for each part of what it gets. */
vec3 reflectedBy(vec3 colour) { return pow(colour, vec3(2.2)); }

/** Colour of the soil and share of snow at a level or at the first coarser one that knows it, smooth even where one of its pixels covers many of the screen: a cubic filter in four readings. */
vec4 soilIn(vec2 place, int from) {
  for (int level = from; level < LEVELS; level++) {
    if (!within(pixelOf(place, level))) continue;
    vec3 at = onLevel(place, level);
    if (!isKnown(textureLod(u_soils, at, 0.0).a)) continue;
    float size = float(textureSize(u_soils, 0).x);
    vec2 pixel = at.xy * size - 0.5;
    vec2 part = fract(pixel);
    vec2 rest = 1.0 - part;
    vec2 first = rest * rest * rest / 6.0;
    vec2 second = (4.0 - 6.0 * part * part + 3.0 * part * part * part) / 6.0;
    vec2 last = part * part * part / 6.0;
    vec2 left = first + second;
    vec4 places = vec4(pixel - part - 0.5 + second / left, pixel - part + 1.5 + last / (1.0 - left)) / size;
    vec4 found = mix(
      mix(textureLod(u_soils, vec3(places.zw, at.z), 0.0), textureLod(u_soils, vec3(places.xw, at.z), 0.0), left.x),
      mix(textureLod(u_soils, vec3(places.zy, at.z), 0.0), textureLod(u_soils, vec3(places.xy, at.z), 0.0), left.x), left.y);
    return vec4(found.rgb, fromHalf(found.a));
  }
  return vec4(u_rock, 0.0);
}

/**
 * Colour of the ground at a place, for its slope and for the metres that a pixel of the screen covers there. Where it is too steep, neither
 * soil nor snow holds, and rock shows. Snow lasts where it is flatter, and stops at a clear edge, however large the pixels that tell of it.
 */
vec3 groundColour(vec2 place, float level, vec3 normal, float covered) {
  float wanted = clamp(level, 0.0, float(LEVELS - 1));
  int first = int(wanted);
  vec4 soil = mix(soilIn(place, first), soilIn(place, min(first + 1, LEVELS - 1)), fract(wanted));
  float told = pixelMetres(place, 0) * exp2(max(wanted, log2(u_pixels / ${(TILE_SIZE * 2 ** SOIL_FINEST).toFixed(1)})));
  float soft = 0.5 * clamp(covered / told, 0.12, 1.0);
  float snow = smoothstep(0.5 - soft, 0.5 + soft, soil.a + 0.6 * (normal.z - 0.85));
  float holds = smoothstep(cos(radians(55.0)), cos(radians(38.0)), normal.z);
  return mix(u_rock, mix(soil.rgb, u_ice, snow), holds);
}`;
