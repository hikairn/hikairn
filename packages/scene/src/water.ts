/** Ripples on ripples: cells of each layer across the world, about 25 m to 1.5 m wide, then of the gusts, 55 km to 3 km wide. */
const RIPPLES = [20, 21, 22, 23, 24].map((power) => 2 ** power);
const GUSTS = [9, 11, 13].map((power) => 2 ** power);
/** Turn and size of each layer. They share no multiple, so no line shows. */
const LAYERS = [...RIPPLES, ...GUSTS].map((cells, i) => ({ angle: (i % RIPPLES.length) * 0.73 + 0.4, cells: cells * (1 + (i % RIPPLES.length) * 0.139) }));
/** Such a layer, as the two columns of a matrix. */
const turned = ({ angle, cells }: (typeof LAYERS)[number]) => [Math.cos(angle) * cells, Math.sin(angle) * cells, -Math.sin(angle) * cells, Math.cos(angle) * cells];

/** Colour of the water itself. */
export const waterColourShader = `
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

/**
 * Colour of the water in a photo. No water sends back much light in every colour, so what does is a cloud, or the ice of another season,
 * and tells nothing of the water. It then has its usual colour.
 */
vec3 waterIn(vec3 own) {
  const vec3 USUAL = vec3(0.012, 0.03, 0.036);
  return mix(own, USUAL, smoothstep(0.08, 0.25, min(own.r, min(own.g, own.b))));
}`;

/** Lakes and seas: ripples that reflect the sky, the slopes around and the sun. */
export const ripplesShader = `
/** From a place to the cells of each layer. Every cell of the world has its own number, so that nothing repeats. */
const mat2 LAYERS[${LAYERS.length}] = mat2[](${LAYERS.map((layer) => `mat2(${turned(layer).map((value) => value.toFixed(2)).join(", ")})`).join(", ")});
/** Cell of each layer that holds the origin, and where the origin is in it. */
uniform ivec2 u_layerCell[${LAYERS.length}];
uniform vec2 u_inLayer[${LAYERS.length}];
uniform float u_time;

/** Share of each layer in the slopes of the water, from ripples of 25 m to those of 1.5 m. Short ones are the steepest. */
const float SHARES[5] = float[](0.04, 0.08, 0.18, 0.3, 0.4);

/** Cell of a layer at a place, and where the place is between its corners. */
ivec2 cellOf(int layer, vec2 place, out vec2 part) {
  vec2 position = LAYERS[layer] * place + u_inLayer[layer];
  vec2 corner = floor(position);
  part = position - corner;
  part *= part * (3.0 - 2.0 * part);
  return u_layerCell[layer] + ivec2(corner);
}

/** Width of the cells of a layer. */
float widthOf(int layer, float metres) { return metres / length(LAYERS[layer][0]); }

float randomGust(ivec2 cell) { return float(mixedFrom(cell) >> 8) / 16777216.0; }

vec2 randomSlope(ivec2 cell) {
  float angle = float(mixedFrom(cell) >> 8) * (6.2831853 / 16777216.0);
  // Each ripple swings at its own pace.
  return vec2(cos(angle + u_time), sin(angle + u_time));
}

/**
 * Slope of the ripples, and in z the spread of the slopes too small to be seen, squared. The whole follows the measures
 * of Cox and Munk, 1954, for a breeze of 1 to 5 m/s that comes and goes. Water is never smoother, or the sun would turn it all white.
 */
vec3 ripples(vec2 place, float metres, float footprint) {
  vec2 part;
  float gusts = 0.5;
  for (int layer = ${RIPPLES.length}; layer < ${LAYERS.length}; layer++) {
    // From afar, a pixel shows the mean of many gusts.
    float seen = smoothstep(2.0, 8.0, widthOf(layer, metres) / footprint);
    if (seen == 0.0) continue;
    ivec2 cell = cellOf(layer, place, part);
    vec2 rows = mix(vec2(randomGust(cell), randomGust(cell + ivec2(0, 1))), vec2(randomGust(cell + ivec2(1, 0)), randomGust(cell + 1)), part.x);
    gusts += 0.4 * (mix(rows.x, rows.y, part.y) - 0.5) * seen;
  }
  float wind = mix(1.0, 5.0, smoothstep(0.35, 0.65, gusts));
  float spread = 0.0015 + 0.00256 * wind;
  vec3 slope = vec3(0.0, 0.0, spread * 0.4);
  for (int layer = 0; layer < ${RIPPLES.length}; layer++) {
    float seen = smoothstep(3.0, 10.0, widthOf(layer, metres) / footprint);
    slope.z += 0.6 * SHARES[layer] * spread * (1.0 - seen);
    if (seen == 0.0) continue;
    ivec2 cell = cellOf(layer, place, part);
    vec2 top = mix(randomSlope(cell), randomSlope(cell + ivec2(1, 0)), part.x);
    vec2 bottom = mix(randomSlope(cell + ivec2(0, 1)), randomSlope(cell + 1), part.x);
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
  /** The last step above the ground, and the slope up to the ground there. */
  vec2 before = vec2(0.0);
  for (int i = 0; i < 26 && skyline <= rise; i++) {
    float slope = (groundHeight(place + way * away, int(level + max(0.0, log2(away / 400.0)))) - height) / away;
    // Without any slope behind it, a ray takes the light of the closest one. Or it meets the ground between two steps.
    if (slope > skyline) {
      skyline = slope;
      met = slope > rise ? mix(before.x, away, clamp((rise - before.y) / (slope - before.y), 0.0, 1.0)) : away;
    }
    before = vec2(away, slope);
    away *= 1.36;
  }
  float top = height + min(skyline, rise) * met;
  if (skyline > rise) skyline += blur;
  float share = smoothstep(-blur, blur, skyline - rise);
  if (share == 0.0 || met == 0.0) return vec4(0.0);
  vec2 there = place + way * met;
  int coarse = int(level + max(0.0, log2(met / 400.0)));
  vec4 point = screenOf(there, top);
  vec2 screen = point.xy / point.w * 0.5 + 0.5;
  // What the map shows there, or the usual colour of a slope when it is out of view.
  float inView = point.w > 0.0 ? smoothstep(0.0, 0.08, min(min(screen.x, screen.y), min(1.0 - screen.x, 1.0 - screen.y))) : 0.0;
  vec3 own = mix(vec3(0.09, 0.1, 0.07), reflectedBy(coloursAt(clamp(screen, 0.0, 1.0), 0.0), 0.0, 1.0), inView);
  return vec4(own * lightOn(groundAt(there, float(coarse) + 1.0), top, sun), share);
}

/** Light that the water reflects towards the eye, then the share of its own light that this replaces. */
vec4 reflectedAt(Seen seen, float level, vec3 sun) {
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
  float reached = groundAt(seen.place, level).light.r * sunUnderClouds(seen.place, seen.height, sun, distance * u_pixelAngle);
  vec3 sparkle = sunLight(seen.height, sun) * reached * min(glint * sunFresnel / max(-4.0 * ray.z, 0.4), 6.0);

  return vec4(mix(sky, slopes.rgb, slopes.a) * reflected + sparkle, reflected);
}`;

/** Where the layers are, computed in double precision. */
export function waterUniforms(origin: readonly number[]) {
  const places = LAYERS.flatMap((layer) => {
    const [a, b, c, d] = turned(layer).map((value) => Number(value.toFixed(2)));
    return [a * origin[0] + c * origin[1], b * origin[0] + d * origin[1]];
  });
  return { u_layerCell: places.map(Math.floor), u_inLayer: places.map((place) => place - Math.floor(place)), u_time: performance.now() / 700 };
}
