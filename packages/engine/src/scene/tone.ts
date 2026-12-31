/**
 * Light that comes out as it is, and how much the gap between sun and shade is widened around it,
 * as a screen would flatten it.
 */
export const GRAY = 0.18;
export const CONTRAST = 1.1;
/** Power by which screens darken the colors that they are given. */
export const GAMMA = 2.2;
/** Shares of red, green and blue in what looks bright. */
export const LUMINANCE = [0.21, 0.72, 0.07] as const;

export const brightness = (light: readonly number[]) =>
  light.reduce((sum, value, i) => sum + value * LUMINANCE[i], 0);

/** How a camera renders light, for the ground as for the trails drawn on it. */
export const toneShader = `
/** How long the whole picture is exposed. */
uniform float u_exposed;

/**
 * Keeps colors true and only holds back the brightest, as Khronos PBR Neutral,
 * https://github.com/KhronosGroup/ToneMapping. Its first step is left out: it removes the shine of
 * a smooth surface, which a map does not have.
 */
vec3 toneOf(vec3 light) {
  const float START = 0.6;
  const float PALER = 0.15;
  float peak = max(light.r, max(light.g, light.b));
  if (peak < START) return light;
  float held = 1.0 - (1.0 - START) * (1.0 - START) / (peak + 1.0 - 2.0 * START);
  light *= held / peak;
  return mix(vec3(held), light, 1.0 / (PALER * (peak - held) + 1.0));
}

/**
 * Colors of a light on the screen, with a wider gap between sun and shade. Films do so in each of
 * their three layers, which makes colors stronger. Half of it is done on the whole light instead,
 * or haze would turn deep blue.
 */
vec3 colorsOf(vec3 light) {
  const float GRAY = ${GRAY};
  const float CONTRAST = ${CONTRAST};
  light = max(light, vec3(0.0)) * u_exposed;
  light = GRAY * pow(light / GRAY, vec3(CONTRAST));
  float whole = max(dot(light, vec3(${LUMINANCE})), 1e-5);
  return pow(toneOf(light * pow(whole / GRAY, CONTRAST - 1.0)), vec3(1.0 / float(${GAMMA})));
}

/** Light that a color of the screen stands for. */
vec3 lightIn(vec3 color) { return pow(color, vec3(${GAMMA})); }`;
