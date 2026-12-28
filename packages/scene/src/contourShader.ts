/**
 * Contour lines, drawn where the ground on the screen passes a round height. Their width is counted on the screen, so no slope stretches them.
 * They fade as if they were painted on the ground: with the distance, as thinner lines would, and where they get close to each other, so
 * that all of them together never darken a slope more than those of a gentle one.
 */
export const contourShader = `
/** Heights between two lines, then between two strong ones, in metres. Nothing when there are none. */
uniform vec2 u_contours;
uniform vec3 u_contour;

/** Pixels between two lines from which they have all their strength. */
const float APART = 16.0;

/** Share of a pixel that lines every so many metres take, for a height that changes by some metres from this pixel to the next. */
float lineAt(float height, float change, float every, float width) {
  float away = abs(fract(height / every + 0.5) - 0.5) * every / change;
  return clamp(0.5 * width + 0.5 - away, 0.0, 1.0) * min(every / change / APART, 1.0);
}

float contourAt(float height, float distance) {
  float change = max(length(vec2(dFdx(height), dFdy(height))), 1e-4);
  if (u_contours.x == 0.0) return 0.0;
  // The distance of the centre of the view, over that of this place.
  float near = min(u_reach * u_metres / distance, 1.0);
  return near * max(0.3 * lineAt(height, change, u_contours.x, 1.0), 0.6 * lineAt(height, change, u_contours.y, 1.5));
}`;
