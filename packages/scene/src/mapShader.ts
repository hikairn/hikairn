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

/** Colour of the soil and what grows there at a level or at the first coarser one that knows it, smooth even where one of its pixels covers many of the screen: a cubic filter in four readings. */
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
    return vec4(found.rgb, growthOf(found.a));
  }
  return vec4(u_rock, 0.0);
}

/** How far the colour of a meadow is from that of the same ground left bare. */
const vec3 GREENER = vec3(-0.16, -0.06, -0.15);

/** Share of a pixel that something takes, where its share is known over a much larger one, for the metres that both cover. It stops at a clear edge. */
float edged(float share, float covered, float told) {
  float soft = 0.5 * clamp(covered / told, 0.15, 1.0);
  return smoothstep(0.5 - soft, 0.5 + soft, share);
}

/**
 * Colour of the ground at a place, for the metres that a pixel of the screen covers there. Pictures taken from space tell its tint, and how much
 * plants or ice there is around. Its slope, known much more finely, tells where: both hold on ledges, and leave what is steeper than its
 * surroundings to the rock.
 */
vec3 groundColour(vec2 place, float level, Ground ground, float covered) {
  float wanted = clamp(level, 0.0, float(LEVELS - 1));
  int first = int(wanted);
  vec4 soil = mix(soilIn(place, first), soilIn(place, min(first + 1, LEVELS - 1)), fract(wanted));
  float told = pixelMetres(place, 0) * exp2(max(wanted, log2(u_pixels / ${(TILE_SIZE * 2 ** SOIL_FINEST).toFixed(1)})));
  float fine = slopeAt(ground, place, level).normal.z;
  float ledge = fine - slopeAt(ground, place, max(wanted, log2(u_pixels / ${(TILE_SIZE * 2 ** SOIL_FINEST).toFixed(1)})) + 2.0).normal.z;
  float plants = max(soil.a, 0.0);
  vec3 bare = soil.rgb + GREENER * (edged(plants + 2.0 * ledge * smoothstep(0.0, 0.2, plants), covered, told) - plants);
  float ice = max(-soil.a, 0.0);
  float holds = smoothstep(cos(radians(55.0)), cos(radians(38.0)), fine);
  return mix(mix(bare, u_rock, 0.6 * (1.0 - holds)), u_ice, holds * edged(ice + 0.6 * (fine - 0.85) * step(0.01, ice), covered, told));
}`;
