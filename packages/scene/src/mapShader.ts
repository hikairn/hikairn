/** Reads what the map has drawn, and finds how much light the ground there sends back. */
export const mapShader = `
uniform sampler2D u_colours;
uniform highp sampler2D u_depths;
uniform float u_depthRange;
/** What makes the ground send back the light that it really does. */
uniform float u_tone;

/** Share of the light that the ground sends back, for a colour of the map. */
vec3 reflectedBy(vec3 colour) {
  vec3 own = pow(colour, vec3(2.2));
  return own * u_tone / (1.0 + (u_tone - 1.0) * own);
}

/** Colours of the map at a point of the screen. */
vec3 coloursAt(vec2 screen) {
  vec4 drawn = textureLod(u_colours, screen, 0.0);
  return drawn.rgb / max(drawn.a, 0.01);
}

/** Depth of a pixel. When its middle shows the sky but not its sides, the depth of the ground beside it. */
float depthAt(vec2 screen, float covered) {
  float depth = textureLod(u_depths, screen, 0.0).r;
  if (depth < 1.0 || covered == 0.0) return depth;
  vec2 pixel = 1.0 / vec2(textureSize(u_depths, 0));
  for (int i = 0; i < 4; i++) depth = min(depth, textureLod(u_depths, screen + pixel * (i < 2 ? vec2(float(i * 2 - 1), 0.0) : vec2(0.0, float(i * 2 - 5))), 0.0).r);
  return depth;
}`;
