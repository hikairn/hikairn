/** Reads what the map has drawn, whether photos or colours, and finds how much light the ground there sends back. */
export const mapShader = `
uniform sampler2D u_colours;
uniform highp sampler2D u_depths;
uniform float u_depthRange;
/** What makes the ground send back the light that it really does. */
uniform float u_tone;
/** Whether the map shows photos, which hold the light they were taken in. */
uniform bool u_photos;

/**
 * Takes out of a photo the light and the tint it already holds. No ground is bluer than grey: that blue comes from the sky.
 * Leaves take in blue as much as red, so what sends back almost as much blue as green has no leaves, and is not green either.
 * Hardly any ground sends back less than 2 % of the light: what looks darker was in the shade.
 */
vec3 withoutItsLight(vec3 own) {
  const float DARKEST = 0.02;
  own.rg = max(own.rg, own.b);
  own.g = mix(own.g, min(own.g, own.r), smoothstep(0.45, 0.7, own.b / max(own.g, 0.001)));
  float grey = dot(own, vec3(0.21, 0.72, 0.07));
  return own + (sqrt(grey * grey + DARKEST * DARKEST) - grey) * vec3(1.0, 1.0, 0.88);
}

/** No ground sends back more light than fresh snow. What looks brighter got more light than was found, so it comes gently to that limit. */
vec3 upToSnow(vec3 own) {
  const float SNOW = 0.9;
  float most = max(own.r, max(own.g, own.b)) / SNOW;
  return own / pow(1.0 + pow(most, 8.0), 0.125);
}

float brightnessIn(vec3 light) { return dot(light, vec3(0.21, 0.72, 0.07)); }

/** Share of the light that the ground sends back, for a colour of the map in linear light. */
vec3 reflectedBy(vec3 own, float water, float held) {
  if (u_photos) own = mix(upToSnow(withoutItsLight(own / held)), own, water);
  return own * u_tone / (1.0 + (u_tone - 1.0) * own);
}
/** The same for a colour that was chosen. */
vec3 reflectedBy(vec3 chosen) { return reflectedBy(pow(chosen, vec3(2.2)), 1.0, 1.0); }

/** Light held by a photo where it has a colour. The part after the comma blends a level with the next. */
float heldIn(vec3 own, vec2 place, float level) {
  if (!u_photos) return 1.0;
  float sent = brightnessIn(own);
  int first = int(level);
  return mix(1.0, mix(heldAt(place, first, sent), heldAt(place, first + 1, sent), fract(level)), u_local);
}

/** Colours of the map around a point of the screen, in linear light, as a mean over 2 ^ level pixels. */
vec3 coloursAt(vec2 screen, float level) {
  vec4 drawn = textureLod(u_colours, screen, level);
  return pow(drawn.rgb / max(drawn.a, 0.01), vec3(2.2));
}

/** Depth of a pixel. When its middle shows the sky but not its sides, the depth of the ground beside it. */
float depthAt(vec2 screen, float covered) {
  float depth = textureLod(u_depths, screen, 0.0).r;
  if (depth < 1.0 || covered == 0.0) return depth;
  vec2 pixel = 1.0 / vec2(textureSize(u_depths, 0));
  for (int i = 0; i < 4; i++) depth = min(depth, textureLod(u_depths, screen + pixel * (i < 2 ? vec2(float(i * 2 - 1), 0.0) : vec2(0.0, float(i * 2 - 5))), 0.0).r);
  return depth;
}`;
