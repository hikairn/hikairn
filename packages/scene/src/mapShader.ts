/** Reads what the map has drawn, over the biomes of the Earth. */
export const mapShader = `
uniform sampler2D u_colours;
uniform highp sampler2D u_depths;
uniform float u_depthRange;
uniform sampler2D u_biomes;
uniform vec2 u_biomesFrom;
uniform vec3 u_bare;
uniform vec3 u_plants;
uniform vec3 u_desert;
uniform vec3 u_ice;

/** Light that a colour sends back, for each part of what it gets. */
vec3 reflectedBy(vec3 colour) { return pow(colour, vec3(2.2)); }

/** Colour of the ground at a place. A pixel of the biomes is many kilometres wide, and a cubic filter in four readings keeps it from being seen. */
vec3 groundColour(vec2 place) {
  vec2 size = vec2(textureSize(u_biomes, 0));
  vec2 pixel = (u_biomesFrom + place) * size - 0.5;
  vec2 part = fract(pixel);
  vec2 rest = 1.0 - part;
  vec2 first = rest * rest * rest / 6.0;
  vec2 second = (4.0 - 6.0 * part * part + 3.0 * part * part * part) / 6.0;
  vec2 last = part * part * part / 6.0;
  vec2 left = first + second;
  vec4 places = vec4(pixel - part - 0.5 + second / left, pixel - part + 1.5 + last / (1.0 - left)) / size.xyxy;
  vec3 biome = mix(
    mix(textureLod(u_biomes, places.zw, 0.0), textureLod(u_biomes, places.xw, 0.0), left.x),
    mix(textureLod(u_biomes, places.zy, 0.0), textureLod(u_biomes, places.xy, 0.0), left.x), left.y).rgb;
  return u_bare + biome.r * (u_plants - u_bare) + biome.g * (u_desert - u_bare) + biome.b * (u_ice - u_bare);
}`;
