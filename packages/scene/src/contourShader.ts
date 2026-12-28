/**
 * Contour lines, drawn where the ground on the screen passes a round height. Their width is counted on the screen, so no slope stretches them.
 */
export const contourShader = `
/** Heights between two lines, then between two strong ones, in metres. Nothing when there are none. */
uniform vec2 u_contours;
uniform vec3 u_contour;

/** Share of a pixel that lines every so many metres take, for a height that changes by some metres from this pixel to the next. */
float lineAt(float height, float change, float every, float width) {
  float away = abs(fract(height / every + 0.5) - 0.5) * every / change;
  // Lines too close to each other would only grey the slope.
  return clamp(0.5 * width + 0.5 - away, 0.0, 1.0) * smoothstep(3.0, 9.0, every / change);
}

float contourAt(float height) {
  float change = max(length(vec2(dFdx(height), dFdy(height))), 1e-4);
  if (u_contours.x == 0.0) return 0.0;
  return max(0.3 * lineAt(height, change, u_contours.x, 1.0), 0.6 * lineAt(height, change, u_contours.y, 1.5));
}`;
