/**
 * Woods too far for each tree to be drawn. They are the same trees at the same places, which each pixel looks for along its own line
 * of sight. A photo taken from above only has streaks to show on the slopes.
 */
export const canopyShader = `
struct Canopy {
  /** Share of the pixel that it takes. */
  float share;
  vec3 normal;
  vec3 own;
  /** Share of the sun and of the sky that gets between the trees. */
  vec2 light;
};

/** Colour of a wood around a place, as the map shows it. */
vec3 woodAround(Seen seen, vec3 normal, float metres) {
  const int POINTS = 7;
  const float RADIUS = 25.0;
  vec3 sum = vec3(0.0);
  float leaves = 0.001;
  for (int i = 0; i < POINTS; i++) {
    float turn = float(i) * 2.4;
    vec2 aside = RADIUS * sqrt(float(i) / float(POINTS)) * vec2(cos(turn), sin(turn));
    vec4 point = screenOf(seen.place + aside / metres, seen.height - dot(aside, normal.xy) / max(normal.z, 0.3));
    vec4 drawn = textureLod(u_colours, point.xy / point.w * 0.5 + 0.5, 0.0);
    vec3 own = drawn.rgb / max(drawn.a, 0.01);
    float leaf = leafy(own) * brightnessOf(own);
    sum += leaf * own;
    leaves += leaf;
  }
  return mix(u_wood, sum / leaves, smoothstep(0.0, 0.05, leaves / float(POINTS)));
}

/** What a line of sight meets in a wood: the side it turns and, in w, how far up the tree it is. The dark ground is 0. */
vec4 crownMet(vec2 place, Wood wood, float highest, vec3 ray, float rise, float metres, out vec3 tint) {
  const int STEPS = 14;
  tint = vec3(1.0);
  // No step is longer than half of the room of a tree, or the line would jump over some of them.
  float down = min(highest / float(STEPS), 0.5 * wood.room * rise);
  ivec2 cell;
  Tree tree;
  float crown;
  for (int i = 0; i < STEPS; i++) {
    float over = highest - (float(i) + 0.5) * down;
    vec2 there = place - ray.xy * over / rise / metres;
    ivec2 entered = ivec2(floor(there * CELLS + u_inCell));
    if (i == 0 || entered != cell) {
      cell = entered;
      tree = treeAt(cell, wood);
      crown = crownOf(tree);
    }
    vec2 aside = (there - tree.place) * metres / crown;
    float away = length(aside);
    if (over > crownHeight(tree, away)) continue;
    tint = treeTint(tree);
    // The side of a cone, or of a ball.
    vec3 side = tree.kind < 2 ? vec3(aside / max(away, 0.01), 0.55) : vec3(aside, sqrt(max(1.0 - away * away, 0.0)) + 0.1);
    return vec4(normalize(side), over / tree.tall);
  }
  // Close to level, the line is still among the tops when it stops.
  return vec4(0.0, 0.0, 1.0, 1.0 - float(STEPS) * down / highest);
}

/** Share of a wood that trees do not already hide, with what it shows. */
Canopy canopyAt(Seen seen, Ground ground, float distance, float hidden) {
  Canopy canopy = Canopy(0.0, ground.normal, vec3(0.0), vec2(1.0));
  float pixel = distance * u_pixelAngle;
  // Once a pixel holds many trees, it shows the mean that the map already has.
  canopy.share = float(u_realistic) * (1.0 - hidden) * woodOf(ground.cover.g) * (1.0 - shownAt(distance)) * (1.0 - smoothstep(8.0, 20.0, pixel));
  if (canopy.share == 0.0) return canopy;
  float metres = metresAt(seen.place);

  // Mean of a wood: its tops in the light, and the dark between them.
  const vec2 MEAN = vec2(0.6, 0.65);
  vec3 tint = vec3(1.0);
  canopy.light = MEAN;
  vec3 ray = seen.path / distance;
  // Height over the slope gained by each metre back towards the eye. On a slope seen from its edge, trees hide one another.
  float rise = -dot(ray, ground.normal) / max(ground.normal.z, 0.3);
  float seenApart = (1.0 - smoothstep(0.8, 3.5, pixel)) * smoothstep(0.05, 0.25, rise);
  vec3 known;
  if (seenApart > 0.0 && findCover(seen.place, 0, treeLevels(), known)) {
    const int LINES = 3;
    Wood wood = woodAt(seen.place, seen.height);
    vec2 across = normalize(vec2(ray.y, -ray.x) + 1e-5);
    vec4 met = vec4(0.0);
    vec2 light = vec2(0.0);
    vec3 tints = vec3(0.0);
    for (int i = 0; i < LINES; i++) {
      vec2 aside = across * (float(i) - 1.0) / 3.0 + normalize(ray.xy + 1e-5) * (float((i * 2) % LINES) - 1.0) / 3.0 / rise;
      vec3 own;
      vec4 crown = crownMet(seen.place + aside * pixel / metres, wood, 1.2 * ground.cover.g, ray, rise, metres, own);
      met += crown / float(LINES);
      tints += own / float(LINES);
      light += mix(vec2(0.25, 0.4), vec2(0.9), smoothstep(0.15, 0.75, crown.w)) / float(LINES);
    }
    canopy.normal = normalize(mix(ground.normal, met.xyz, seenApart));
    canopy.light = mix(MEAN, light, seenApart);
    tint = mix(tint, tints, seenApart);
  }
  canopy.own = leavesOf(woodAround(seen, ground.normal, metres)) * tint;
  return canopy;
}`;
