/**
 * Contour lines, drawn where the measured ground passes a round height. The triangles of the ground
 * change with the zoom, and would move them. Their width is counted on the screen, so no slope
 * stretches them. They get thinner as if they were painted on the ground: with the distance, where
 * it is seen from the side, and where they get close to each other, so that all of them together
 * never darken a slope more than those of a gentle one.
 */
export const contourShader = `
/** Heights between two lines, then between two strong ones, in meters, and how much they show. */
uniform vec3 u_contours;
uniform vec3 u_contour;
/** Pixels drawn for a point of the screen. */
uniform float u_pixelRatio;

/** Points of the screen between two lines from which they have all their strength. */
const float APART = 9.0;
/** Widths of the usual lines and of the strong ones, in points, then how much each darkens the ground. */
const vec2 WIDTHS = vec2(0.7, 1.0);
const vec2 STRENGTHS = vec2(0.5, 0.85);

/**
 * Share of a pixel that a line takes when its middle is some pixels away. Its edges fade over a
 * pixel on each side, and one thinner than that is paler, or it would look like stairs.
 */
float strokeAt(float away, float width) {
  float reach = 0.5 * width + 1.0;
  return min(width / reach, 1.0) * (1.0 - smoothstep(0.0, reach, away));
}

/**
 * Share of a pixel that lines every so many meters take, for a height that changes by some meters
 * from this pixel to the next.
 */
float lineAt(float height, float change, float every, float width) {
  float apart = every / change;
  float away = abs(fract(height / every + 0.5) - 0.5) * apart;
  return strokeAt(away, width * min(apart / (APART * u_pixelRatio), 1.0) * u_pixelRatio);
}

float contourAt(float height, vec3 way, float distance) {
  float change = max(length(vec2(dFdx(height), dFdy(height))), 1e-4);
  // The distance of the center of the view, over that of this place, then half as wide on ground
  // seen from its side as from above.
  float width = min(u_reach * u_meters / distance, 1.0) * (0.5 - 0.5 * way.z / distance);
  return u_contours.z
    * max(STRENGTHS.x * lineAt(height, change, u_contours.x, WIDTHS.x * width),
      STRENGTHS.y * lineAt(height, change, u_contours.y, WIDTHS.y * width));
}`;
