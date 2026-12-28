/** What the air does to the light between a place and the eye. It only depends on the way through it, never on the zoom. */
export const airShader = `
/** Molecules scatter blue the most. Dust and water scatter every colour, mostly forward. Per metre, at sea level. */
const vec3 MOLECULES = vec3(5.8e-6, 13.5e-6, 33.1e-6);
const vec3 HAZE = vec3(4e-6);
/** Heights over which molecules, then haze, get rarer. */
const vec2 THINNING = vec2(8000.0, 1500.0);
/** Ozone absorbs yellow and green, hence the blue hour. From right above. */
const vec3 OZONE = vec3(0.01, 0.028, 0.0013);
const float TOP = 60000.0;
/** The eye gets used to some of the blue of the air, as to any light. */
const float NOTICED = 0.6;
/** Light of the air compared to the ground, as each part of the air also gets light from the rest. */
const float GLOW = 2.4;

/** Air crossed up to space, compared to right above. */
float airMass(float rise) { return 1.0 / (rise + 0.025 * exp(-11.0 * rise)); }

/** Light of the sun that reaches some height, compared to space. */
vec3 sunThrough(float height, float rise) {
  vec2 above = THINNING * exp(-height / THINNING);
  // The Earth hides the sun from the lowest air first.
  float risen = smoothstep(-0.02, 0.01, rise + sqrt(2.0 * height / EARTH_RADIUS));
  return risen * exp(-(MOLECULES * above.x + HAZE * above.y + OZONE) * airMass(max(rise, 0.0)));
}

struct Air {
  /** Light it sends to the eye. */
  vec3 light;
  /** Share of what is behind that still gets through. */
  vec3 clear;
};

/** Follows a line from a height, with the light it gathers on its way. Its end is the closest to the eye if \`towardsEye\`. */
Air airAlong(float height, float rise, float size, float share, int steps, bool towardsEye, float towards, vec3 sun, vec3 ambient) {
  float molecules = 0.1875 * (1.0 + towards * towards);
  float haze = 0.1275 / pow(1.49 - 1.4 * towards, 1.5);
  // A camera set for the ground in the evening would burn the sky, so it is set in between.
  float set = pow(u_exposure, -0.45);
  vec3 outside = u_sunOutside * u_exposure * set;
  Air air = Air(vec3(0.0), vec3(1.0));
  for (int i = 0; i < steps; i++) {
    // Steps get longer further away.
    vec2 ends = vec2(i, i + 1) / float(steps);
    ends *= ends * size;
    float away = 0.5 * (ends.x + ends.y);
    float at = max(height + away * rise + away * away * (1.0 - rise * rise) / (2.0 * EARTH_RADIUS), 0.0);
    vec2 amount = exp(-at / THINNING) * (ends.y - ends.x) * share;
    vec3 scattered = MOLECULES * amount.x + HAZE * amount.y;
    vec3 light = GLOW * (outside * sunThrough(at, sun.z) * (MOLECULES * amount.x * molecules + HAZE * amount.y * haze) + ambient * set * scattered * 0.25);
    vec3 clear = exp(-scattered);
    air.light = towardsEye ? air.light * clear + light : air.light + air.clear * light;
    air.clear *= clear;
  }
  return air;
}

/** Air between the ground and the eye. */
Air airBefore(Seen seen, vec3 sun, vec3 ambient) {
  float distance = length(seen.path);
  vec3 back = -seen.path / distance;
  float height = max(seen.height, 0.0);
  // Up to the eye or to space, whichever comes first.
  float size = min(distance, max(TOP - height, 0.0) * airMass(max(back.z, 0.0)));
  // Photos were taken through the air above, so only the rest of the way counts.
  return airAlong(height, back.z, size, (1.0 - abs(back.z)) * NOTICED, 4, true, dot(-back, sun), sun, ambient);
}

/** Air from a height to space. */
Air skyAlong(float height, vec3 ray, int steps, vec3 sun, vec3 ambient) {
  float depth = max(TOP - height, 0.0);
  float size = 2.0 * depth / (ray.z + sqrt(ray.z * ray.z + 2.0 * depth / EARTH_RADIUS));
  return airAlong(height, ray.z, size, 1.0, steps, false, dot(ray, sun), sun, ambient);
}

/** Air between space and the eye. */
Air airBeyond(Seen seen, vec3 sun, vec3 ambient) {
  vec3 ray = normalize(seen.path);
  // The flat map hides the bottom of the sky, so it is seen as from a plane at most.
  Air air = skyAlong(clamp(seen.eyeHeight, 0.0, 11000.0), vec3(ray.xy, max(ray.z, 0.0)), 10, sun, ambient);
  if (u_round == 0.0) return air;

  vec4 far = u_fromRound * vec4(v_place * 2.0 - 1.0, 1.0, 1.0);
  vec3 way = normalize(far.xyz / far.w - u_eyeRound);
  float lowest = max(length(cross(u_eyeRound, way)) - 1.0, 0.0) * EARTH_RADIUS;
  // From very far, this layer is thinner than a pixel. It is spread over a few, as a lens does.
  vec2 thickness = max(THINNING, vec2(3.0 * u_metres * u_reach / 1000.0));
  vec2 amount = sqrt(2.0 * PI * EARTH_RADIUS * THINNING) * exp(-lowest / thickness) * THINNING / thickness;
  vec3 clear = exp(-MOLECULES * amount.x - HAZE * amount.y);
  return Air(mix(air.light, GLOW * 0.3 * (1.0 - clear) * (u_sunOutside * u_exposure * smoothstep(-0.1, 0.15, sun.z) + ambient), u_round), mix(air.clear, clear, u_round));
}`;
