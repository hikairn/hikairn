/** Reads what the map has drawn, over the ground that the scene knows. */
export const mapShader = `
uniform sampler2D u_colours;
uniform highp sampler2D u_depths;
uniform float u_depthRange;
uniform mediump sampler2DArray u_soils;
uniform vec3 u_rock;

/** Light that a colour sends back, for each part of what it gets. */
vec3 reflectedBy(vec3 colour) { return pow(colour, vec3(2.2)); }

/** Colour of the soil at a level or at the first coarser one that knows it, smooth even where one of its pixels covers many of the screen: a cubic filter in four readings. */
vec3 soilIn(vec2 place, int from) {
  for (int level = from; level < LEVELS; level++) {
    if (!within(pixelOf(place, level))) continue;
    vec3 at = onLevel(place, level);
    if (textureLod(u_soils, at, 0.0).a < 0.99) continue;
    float size = float(textureSize(u_soils, 0).x);
    vec2 pixel = at.xy * size - 0.5;
    vec2 part = fract(pixel);
    vec2 rest = 1.0 - part;
    vec2 first = rest * rest * rest / 6.0;
    vec2 second = (4.0 - 6.0 * part * part + 3.0 * part * part * part) / 6.0;
    vec2 last = part * part * part / 6.0;
    vec2 left = first + second;
    vec4 places = vec4(pixel - part - 0.5 + second / left, pixel - part + 1.5 + last / (1.0 - left)) / size;
    return mix(
      mix(textureLod(u_soils, vec3(places.zw, at.z), 0.0).rgb, textureLod(u_soils, vec3(places.xw, at.z), 0.0).rgb, left.x),
      mix(textureLod(u_soils, vec3(places.zy, at.z), 0.0).rgb, textureLod(u_soils, vec3(places.xy, at.z), 0.0).rgb, left.x), left.y);
  }
  return u_rock;
}

/** Colour of the ground at a place, for its slope. Neither soil nor snow holds where it is too steep, and rock shows. */
vec3 groundColour(vec2 place, float level, vec3 normal) {
  float wanted = clamp(level, 0.0, float(LEVELS - 1));
  int first = int(wanted);
  vec3 soil = mix(soilIn(place, first), soilIn(place, min(first + 1, LEVELS - 1)), fract(wanted));
  return mix(u_rock, soil, smoothstep(cos(radians(55.0)), cos(radians(38.0)), normal.z));
}`;
