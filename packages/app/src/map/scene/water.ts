/** Size of the pattern of waves compared to the world. It repeats, so that it stays precise anywhere. */
const PATTERN = 2 ** 13;
/** Turn and size of each layer of the pattern. They share no multiple, so the layers never repeat together. */
const TURNS = [0, 1, 2, 3, 4].map((i) => [i * 0.73 + 0.4, 1 + i * 0.139]);
/** A turn, as the two columns of a matrix. */
const turned = ([angle, size]: number[]) => [Math.cos(angle) * size, Math.sin(angle) * size, -Math.sin(angle) * size, Math.cos(angle) * size];

/** Lakes and seas: ripples that reflect the sky, the slopes around and the sun. */
export const waterShader = `
/** Where the origin is in each layer of the pattern. */
uniform vec2 u_pattern[${TURNS.length}];
const mat2 TURNS[${TURNS.length}] = mat2[](${TURNS.map((turn) => `mat2(${turned(turn).map((value) => value.toFixed(6)).join(", ")})`).join(", ")});
uniform float u_time;

/** Share of each layer in the slopes of the water, from ripples of 25 m to those of 1.5 m. Short ones are the steepest. */
const float SHARES[5] = float[](0.04, 0.08, 0.18, 0.3, 0.4);

vec2 randomSlope(ivec2 cell, int cells) {
  float angle = float(mixedFrom(cell & (cells - 1)) >> 8) * (6.2831853 / 16777216.0);
  // Each ripple swings at its own pace.
  return vec2(cos(angle + u_time), sin(angle + u_time));
}

/**
 * Slope of the ripples, and in z the spread of the slopes too small to be seen, squared. The whole follows the measures
 * of Cox and Munk, 1954, for a breeze that comes and goes.
 */
vec3 ripples(vec2 place, float metres, float footprint) {
  float gusts = 0.0;
  for (int layer = 0; layer < 2; layer++) gusts += 0.5 * textureLod(u_clouds, (TURNS[layer] * place * float(${PATTERN}) + u_pattern[layer]) * 0.25, 2.0).r;
  float spread = mix(0.0006, 0.009, smoothstep(0.35, 0.65, gusts));
  vec3 slope = vec3(0.0, 0.0, spread * 0.4);
  for (int octave = 7; octave < 12; octave++) {
    int layer = octave - 7;
    int cells = 1 << octave;
    vec2 position = (TURNS[layer] * place * float(${PATTERN}) + u_pattern[layer]) * float(cells);
    float size = metres / float(${PATTERN}) / float(cells);
    float seen = smoothstep(3.0, 10.0, size / footprint);
    slope.z += 0.6 * SHARES[layer] * spread * (1.0 - seen);
    if (seen == 0.0) continue;
    ivec2 cell = ivec2(floor(position));
    vec2 part = position - vec2(cell);
    part *= part * (3.0 - 2.0 * part);
    vec2 top = mix(randomSlope(cell, cells), randomSlope(cell + ivec2(1, 0), cells), part.x);
    vec2 bottom = mix(randomSlope(cell + ivec2(0, 1), cells), randomSlope(cell + 1, cells), part.x);
    slope.xy += mix(top, bottom, part.y) * sqrt(2.5 * SHARES[layer] * spread) * seen;
  }
  return slope;
}

/** Light of the slopes in front, and the share of a reflection that they fill. Unseen ripples blur its edge. */
vec4 slopesAlong(vec2 place, float height, vec3 ray, float blur, float metres, float level, vec3 sun) {
  float flatPart = max(length(ray.xy), 0.001);
  vec2 way = ray.xy / flatPart / metres;
  float rise = ray.z / flatPart;
  float skyline = 0.0;
  float away = 40.0;
  float met = 0.0;
  float before = 0.0;
  for (int i = 0; i < 26; i++) {
    int coarse = int(level + max(0.0, log2(away / 400.0)));
    float slope = (groundHeight(place + way * away, coarse) - height) / away;
    if (slope > rise) {
      // Between the last step above the ground and the first under it.
      for (int j = 0; j < 4; j++) {
        float middle = 0.5 * (before + away);
        if ((groundHeight(place + way * middle, coarse) - height) / middle > rise) away = middle; else before = middle;
      }
      skyline = slope + blur;
      met = away;
      break;
    }
    // Without any slope behind it, a ray takes the light of the closest one.
    if (slope > skyline) {
      skyline = slope;
      met = away;
    }
    before = away;
    away *= 1.36;
  }
  float share = smoothstep(-blur, blur, skyline - rise);
  if (share == 0.0 || met == 0.0) return vec4(0.0);
  vec2 there = place + way * met;
  int coarse = int(level + max(0.0, log2(met / 400.0)));
  float top = groundHeight(there, coarse);
  vec4 point = screenOf(there, top);
  vec2 screen = point.xy / point.w * 0.5 + 0.5;
  // What the map shows there, or the usual colour of a slope when it is out of view.
  float inView = point.w > 0.0 ? smoothstep(0.0, 0.08, min(min(screen.x, screen.y), min(1.0 - screen.x, 1.0 - screen.y))) : 0.0;
  vec3 own = mix(vec3(0.09, 0.1, 0.07), coloursAt(clamp(screen, 0.0, 1.0), 0.0), inView);
  return vec4(own * lightOn(groundAt(there, float(coarse) + 1.0), top, sun), share);
}

/**
 * Water swallows most of the light that enters it, and mirrors the rest. What is pale and grey in a photo is a reflection or a cloud,
 * while its colour is that of the water, which gets lighter over shallows.
 */
vec3 depthsOf(vec3 own) {
  const float PALEST = 0.018;
  const float BRIGHTEST = 0.045;
  float grey = min(own.r, min(own.g, own.b));
  vec3 tint = own - grey;
  return min(grey, PALEST * u_airShown) + tint * min(BRIGHTEST * u_airShown / max(dot(tint, vec3(0.21, 0.72, 0.07)), 1e-4), 1.0);
}

/** Light of the water towards the eye, from the colour of its depths. */
vec3 waterSeen(vec3 depths, Seen seen, Ground ground, float level, vec3 sun) {
  float metres = metresAt(seen.place);
  float distance = length(seen.path);
  vec3 ray = seen.path / distance;
  float footprint = distance * u_pixelAngle / sqrt(max(-ray.z, 0.01));
  vec3 waves = ripples(seen.place, metres, footprint);
  vec3 normal = normalize(vec3(-waves.xy, 1.0));
  float facing = max(-dot(ray, normal), 0.02);
  float reflected = 0.02 + 0.98 * pow(1.0 - facing, 5.0);

  // Seen at a low angle, water mostly shows the sides of the ripples that face the eye, so it reflects higher.
  float blur = 2.0 * sqrt(waves.z);
  vec3 mirrored = reflect(ray, normal);
  mirrored = normalize(vec3(mirrored.xy, max(mirrored.z, 0.01) + 0.5 * blur * (1.0 - facing)));
  vec3 sky = throughClouds(skySeen(mirrored, sun, false), seen.place, max(seen.height, 0.0), mirrored, sun);
  vec4 slopes = u_local > 0.5 ? slopesAlong(seen.place, seen.height, mirrored, blur, metres, level, sun) : vec4(0.0);

  // Unseen ripples spread the image of the sun.
  vec3 halfway = normalize(sun - ray);
  float rough = 2.0 * waves.z;
  float cosine = max(dot(normal, halfway), 0.0);
  float spread = (1.0 - cosine * cosine) / (cosine * cosine);
  float glint = exp(-spread / rough) / (rough * pow(max(cosine, 0.2), 4.0)) * step(0.0, sun.z);
  float sunFresnel = 0.02 + 0.98 * pow(1.0 - max(dot(halfway, sun), 0.0), 5.0);
  vec3 sparkle = sunLight(seen.height, sun) * ground.light.r * min(glint * sunFresnel / max(-4.0 * ray.z, 0.4), 6.0);

  return depths * (1.0 - reflected) + mix(sky, slopes.rgb, slopes.a) * reflected + sparkle;
}`;

/** Where the pattern is, computed in double precision. */
export const waterUniforms = (origin: readonly number[]) => ({
  u_pattern: TURNS.flatMap((turn) => {
    const [a, b, c, d] = turned(turn).map((value) => Number(value.toFixed(6)) * PATTERN);
    // The gusts are four times as wide, so the count of patterns is kept up to four.
    return [a * origin[0] + c * origin[1], b * origin[0] + d * origin[1]].map((place) => place % 4);
  }),
  u_time: performance.now() / 700,
});
