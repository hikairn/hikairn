/**
 * Contour lines, drawn where the measured ground passes a round height. The triangles that the map draws change with the zoom, and would move them. Their width is counted on the screen, so no slope stretches them.
 * They get thinner as if they were painted on the ground: with the distance, where it is seen from the side, and where they get close to each
 * other, so that all of them together never darken a slope more than those of a gentle one.
 */
export const contourShader = `
/** Heights between two lines, then between two strong ones, in metres. Nothing when there are none. */
uniform vec2 u_contours;
uniform vec3 u_contour;
/** Pixels drawn for a point of the screen. */
uniform float u_pixelRatio;

/** Points of the screen between two lines from which they have all their strength. */
const float APART = 9.0;

/** Share of a pixel that lines every so many metres take, for a height that changes by some metres from this pixel to the next. */
float lineAt(float height, float change, float every, float width) {
  float apart = every / change;
  float away = abs(fract(height / every + 0.5) - 0.5) * apart;
  width *= min(apart / (APART * u_pixelRatio), 1.0) * u_pixelRatio;
  // Its edges fade over a pixel on each side, and one thinner than that is paler, or it would look like stairs.
  float reach = 0.5 * width + 1.0;
  return min(width / reach, 1.0) * (1.0 - smoothstep(0.0, reach, away));
}

float contourAt(Seen seen) {
  if (u_contours.x == 0.0) return 0.0;
  float distance = length(seen.path);
  // Little by little from a level to the next, like the slopes.
  float level = min(levelFrom(distance), float(LEVELS - 1));
  int first = int(level);
  float height = mix(groundHeight(seen.place, first), groundHeight(seen.place, min(first + 1, LEVELS - 1)), fract(level));
  float change = max(length(vec2(dFdx(height), dFdy(height))), 1e-4);
  // The distance of the centre of the view, over that of this place, then half as wide on ground seen from its side as from above.
  float width = min(u_reach * u_metres / distance, 1.0) * (0.5 - 0.5 * seen.path.z / distance);
  return max(0.5 * lineAt(height, change, u_contours.x, 0.7 * width), 0.85 * lineAt(height, change, u_contours.y, width));
}`;
