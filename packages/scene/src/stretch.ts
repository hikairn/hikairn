/**
 * Colours of steep ground in a photo. Taken from above, a photo has few pixels for a cliff, each drawn as a long streak down it.
 * The steeper the ground, the less a photo knows of it, so only the mean colour along the cliff stays. Its shape comes from the relief.
 */
export const stretchShader = `
vec3 coloursOnSlope(Seen seen, Ground ground, float leaves, float distance) {
  vec3 own = coloursAt(v_place, 0.0);
  if (!u_photos) return own;
  // Slope of the whole cliff, and not of each of its rocks.
  const float ROCKS = 8.0;
  vec3 normal = slopeAt(ground, seen.place, max(levelFrom(distance), log2(ROCKS / pixelMetres(seen.place, 0)))).normal;
  // From this many times its length, a streak shows. At twice that, a photo only knows the colour of the cliff.
  const float SEEN = 1.35;
  float longer = mix(1.0 / max(normal.z, 0.12), 1.0, leaves);
  if (longer < SEEN) return own;
  const int POINTS = 8;
  const float WIDEST = 30.0;
  float pixel = distance * u_pixelAngle;
  float reach = max(WIDEST * min(longer / SEEN - 1.0, 1.0), 1.5 * pixel * (longer - SEEN));
  // Each point stands for all the pixels up to the next.
  float between = max(log2(2.0 * reach / float(POINTS) / pixel), 0.0);
  vec2 level = normalize(vec2(normal.y, -normal.x) + 1e-5) * reach / metresAt(seen.place);
  vec3 sum = 0.01 * own;
  float count = 0.01;
  for (int i = 0; i < POINTS; i++) {
    float away = (float(i) + 0.5) / float(POINTS) * 2.0 - 1.0;
    vec2 beside = seen.place + level * away;
    vec4 point = screenOf(beside, groundHeight(beside, int(levelFrom(distance))));
    vec2 screen = point.xy / point.w * 0.5 + 0.5;
    // What stands in front is not this slope.
    float depth = textureLod(u_depths, screen, 0.0).r / u_depthRange;
    float same = 1.0 - smoothstep(0.02, 0.05, abs((1.0 - depth) / (0.5 - 0.5 * point.z / point.w) - 1.0));
    sum += same * coloursAt(screen, between);
    count += same;
  }
  return sum / count;
}`;
