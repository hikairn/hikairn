/** Light that comes out as it is, and how much the gap between sun and shade is widened around it, as a screen would flatten it. */
export const GREY = 0.18;
export const CONTRAST = 1.1;

/** How a camera renders light, for the ground as for the trails drawn on it. */
export const toneShader = `
uniform highp sampler2D u_exposures;

/** How long the whole picture is exposed. */
float exposed() { return texelFetch(u_exposures, ivec2(0), 0).r; }

/**
 * Keeps colours true and only holds back the brightest, as Khronos PBR Neutral, https://github.com/KhronosGroup/ToneMapping.
 * Its first step is left out: it removes the shine of a smooth surface, which a map does not have.
 */
vec3 toneOf(vec3 light) {
  const float START = 0.6;
  float peak = max(light.r, max(light.g, light.b));
  if (peak < START) return light;
  float held = 1.0 - (1.0 - START) * (1.0 - START) / (peak + 1.0 - 2.0 * START);
  light *= held / peak;
  return mix(vec3(held), light, 1.0 / (0.15 * (peak - held) + 1.0));
}

/**
 * Colours of a light on the screen, with a wider gap between sun and shade.
 * Films do so in each of their three layers, which makes colours stronger. Half of it is done on the whole light instead, or haze would turn deep blue.
 */
vec3 coloursOf(vec3 light) {
  const float GREY = ${GREY};
  const float CONTRAST = ${CONTRAST};
  light = max(light, vec3(0.0)) * exposed();
  light = GREY * pow(light / GREY, vec3(CONTRAST));
  float whole = max(dot(light, vec3(0.21, 0.72, 0.07)), 1e-5);
  return pow(toneOf(light * pow(whole / GREY, CONTRAST - 1.0)), vec3(1.0 / 2.2));
}`;
