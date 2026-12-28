/** Size of the pattern of waves compared to the world. It repeats, so that it stays precise anywhere. */
const PATTERN = 2 ** 13;

/** Lakes and seas: ripples that reflect the sky, the slopes around and the sun. */
export const waterShader = `
uniform vec2 u_pattern;
uniform float u_time;

vec2 randomSlope(ivec2 cell, int cells) {
  uvec2 seed = uvec2(cell & (cells - 1)) * uvec2(1597334677u, 3812015801u);
  uint mixed = (seed.x ^ seed.y) * 1597334677u;
  float angle = float(mixed >> 8) * (6.2831853 / 16777216.0);
  // Each ripple swings at its own pace.
  return vec2(cos(angle + u_time), sin(angle + u_time));
}

/** Slope of the ripples, and in z how rough those too small to be seen make the water. */
vec3 ripples(vec2 place, float metres, float footprint) {
  vec3 slope = vec3(0.0);
  for (int octave = 7; octave < 12; octave++) {
    int cells = 1 << octave;
    vec2 position = (place * float(${PATTERN}) + u_pattern) * float(cells);
    float size = metres / float(${PATTERN}) / float(cells);
    float seen = smoothstep(1.0, 3.0, size / footprint);
    slope.z += 0.0003 * (1.0 - seen);
    if (seen == 0.0) continue;
    ivec2 cell = ivec2(floor(position));
    vec2 part = position - vec2(cell);
    part *= part * (3.0 - 2.0 * part);
    vec2 top = mix(randomSlope(cell, cells), randomSlope(cell + ivec2(1, 0), cells), part.x);
    vec2 bottom = mix(randomSlope(cell + ivec2(0, 1), cells), randomSlope(cell + 1, cells), part.x);
    slope.xy += mix(top, bottom, part.y) * 0.018 * seen;
  }
  return slope;
}

/** Colour of the slopes that a ray meets, and whether it meets any. */
vec4 slopesAlong(vec2 place, float height, vec3 ray, float metres, float level, vec3 sun) {
  float away = 30.0;
  float before = 0.0;
  for (int i = 0; i < 28; i++) {
    vec2 there = place + ray.xy * away / metres;
    int coarse = int(level + max(0.0, log2(away / 400.0)));
    if (height + ray.z * away < groundHeight(there, coarse)) {
      // Between the last step above the ground and the first under it.
      for (int j = 0; j < 5; j++) {
        float middle = 0.5 * (before + away);
        if (height + ray.z * middle < groundHeight(place + ray.xy * middle / metres, coarse)) away = middle; else before = middle;
      }
      there = place + ray.xy * away / metres;
      vec4 point = screenOf(there, height + ray.z * away);
      vec2 screen = point.xy / point.w * 0.5 + 0.5;
      // What the map shows there, or the usual colour of a slope when it is out of view.
      float inView = point.w > 0.0 ? smoothstep(0.0, 0.08, min(min(screen.x, screen.y), min(1.0 - screen.x, 1.0 - screen.y))) : 0.0;
      vec3 own = mix(vec3(0.09, 0.1, 0.07), coloursAt(clamp(screen, 0.0, 1.0)), inView);
      return vec4(own * lightOn(groundAt(there, float(coarse) + 1.0), sun), 1.0);
    }
    before = away;
    away *= 1.32;
  }
  return vec4(0.0);
}

/** Light of the water towards the eye, from the colour of its depths. */
vec3 waterSeen(vec3 depths, Seen seen, Ground ground, float level, vec3 sun, vec3 ambient) {
  float metres = metresAt(seen.place);
  float distance = length(seen.path);
  vec3 ray = seen.path / distance;
  float footprint = distance * u_pixelAngle / sqrt(max(-ray.z, 0.01));
  vec3 waves = ripples(seen.place, metres, footprint);
  vec3 normal = normalize(vec3(-waves.xy, 1.0));
  float facing = max(-dot(ray, normal), 0.02);
  float reflected = 0.02 + 0.98 * pow(1.0 - facing, 5.0);

  vec3 mirrored = reflect(ray, normal);
  mirrored.z = max(mirrored.z, 0.02);
  mirrored = normalize(mirrored);
  Air air = throughClouds(skyAlong(max(seen.height, 0.0), mirrored, 5, sun, ambient), seen.place, max(seen.height, 0.0), mirrored, sun, ambient);
  vec3 sky = air.light * u_airLight;
  vec4 slopes = u_round < 0.5 ? slopesAlong(seen.place, seen.height, mirrored, metres, level, sun) : vec4(0.0);

  // Unseen ripples spread the image of the sun.
  vec3 halfway = normalize(sun - ray);
  float rough = waves.z * 2.0 + 0.0004;
  float cosine = max(dot(normal, halfway), 0.0);
  float spread = (1.0 - cosine * cosine) / (cosine * cosine);
  float glint = exp(-spread / rough) / (4.0 * rough * pow(max(cosine, 0.2), 4.0)) * step(0.0, sun.z);
  float sunFresnel = 0.02 + 0.98 * pow(1.0 - max(dot(halfway, sun), 0.0), 5.0);
  vec3 sparkle = lightOf(sun, 0.0) * ground.light.r * min(glint * sunFresnel * 0.25, 6.0);

  return depths * (1.0 - reflected) + mix(sky, slopes.rgb, slopes.a) * reflected + sparkle;
}`;

/** Where the pattern is, computed in double precision. */
export const waterUniforms = (origin: readonly number[]) => ({ u_pattern: origin.map((place) => (place * PATTERN) % 1), u_time: performance.now() / 700 });
