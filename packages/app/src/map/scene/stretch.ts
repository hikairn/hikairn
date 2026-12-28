/**
 * Colours of steep ground in a photo. Taken from above, a photo has few pixels for a cliff, each drawn as a long streak down it.
 * Taking the mean as far along the cliff as the pixel is long down it leaves no streak, and only what the photo really knows.
 */
export const stretchShader = `
vec3 coloursOnSlope(Seen seen, vec3 normal, float distance, float water) {
  vec3 own = coloursAt(v_place, water);
  // From this many times its length, a streak shows.
  const float SEEN = 1.6;
  float longer = 1.0 / max(normal.z, 0.12);
  if (!u_photos || longer < SEEN) return own;
  const int POINTS = 6;
  float reach = 1.5 * distance * u_pixelAngle * (longer - SEEN);
  vec2 level = normalize(vec2(normal.y, -normal.x) + 1e-5) * reach / metresAt(seen.place);
  vec3 sum = own;
  float count = 1.0;
  for (int i = 0; i < POINTS; i++) {
    float away = (float(i) + 0.5) / float(POINTS) * 2.0 - 1.0;
    vec4 point = screenOf(seen.place + level * away, seen.height);
    vec2 screen = point.xy / point.w * 0.5 + 0.5;
    // What stands in front is not this slope.
    float depth = textureLod(u_depths, screen, 0.0).r / u_depthRange;
    float same = 1.0 - smoothstep(0.02, 0.05, abs((1.0 - depth) / (0.5 - 0.5 * point.z / point.w) - 1.0));
    sum += same * coloursAt(screen, water);
    count += same;
  }
  return sum / count;
}`;
