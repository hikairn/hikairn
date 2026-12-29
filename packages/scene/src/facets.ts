/** Levels between the usual one, of two pixels, and the one whose slopes are finer than a pixel. */
export const FINER = 1.5;

/**
 * What a pixel receives. From afar, it holds many slopes, some in the sun and some in the shade, and shows the mean of the light they
 * send back. Lighting their mean slope instead would erase them, and leave far mountains looking blurred.
 */
export const facetsShader = `
/** Longest side of a pixel once laid on the ground, in pixels. Beyond a ridge, the next one may be anywhere. */
const float LONGEST = 8.0;

vec3 receivedInPixel(Seen seen, float distance, vec3 sun) {
  const int FACETS = 3;
  float level = levelFrom(distance) - ${FINER.toFixed(1)};
  float longest = LONGEST * distance * u_pixelAngle / metresAt(seen.place);
  vec2 across = dFdx(seen.place);
  vec2 along = dFdy(seen.place);
  across *= min(longest / max(length(across), 1e-12), 1.0);
  along *= min(longest / max(length(along), 1e-12), 1.0);
  vec3 sum = vec3(0.0);
  for (int i = 0; i < FACETS; i++) {
    float step = (float(i) + 0.5) / float(FACETS) - 0.5;
    sum += receivedAt(seen.place + along * step + across * 0.75 * step, level, sun);
  }
  return sum / float(FACETS);
}

/** What a wall or a roof receives. It stands on the ground of a town, which is close to flat, so what that ground gets tells what reaches it. */
vec2 receivedByWall(vec2 ground, vec3 normal, vec3 sun) {
  float reached = min(ground.x / max(sun.z, 0.1), 1.0);
  return vec2(reached * max(dot(normal, sun), 0.0) + 0.1 * ground.x * (1.0 - normal.z), ground.y * (0.5 + 0.5 * normal.z));
}`;
