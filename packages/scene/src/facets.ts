/**
 * Light of the ground in a pixel. From afar, a pixel holds many slopes, some in the sun and some in the shade, and shows the mean
 * of the light they send back. Lighting their mean slope instead would erase them, and leave far mountains looking blurred.
 */
export const facetsShader = `
/** What stands on the ground of a pixel. */
struct Standing {
  /** Side that a tree or a building turns, and the share of the pixel it takes. */
  vec4 side;
  /** Share of the pixel that leaves take, which let some light through. */
  float leaves;
  /** Share of the pixel that shows the top of a wood, and how much of the sun gets there. Only the mountains around hide it. */
  float top;
  float reached;
  /** Share of the sun and of the sky that what is close leaves. */
  vec2 contact;
};

Ground under(Ground ground, Standing over) {
  ground.light.r = mix(ground.light.r, over.reached, over.top);
  ground.light *= over.contact;
  ground.normal = normalize(ground.normal * (1.0 - over.side.a) + over.side.rgb * 2.0 - over.side.a);
  ground.leaves = over.leaves;
  return ground;
}

/** Mean of what the slopes in a pixel receive, each counting for the surface that it turns to the eye. All have the same surroundings. */
vec2 receivedByFacets(Seen seen, Ground ground, float distance, Standing over, vec3 sun) {
  const int FACETS = 6;
  /** Levels between the usual one, of two pixels, and the one whose slopes are finer than a pixel. */
  const float FINER = 1.5;
  // One slope is enough under a tree or a roof, and when the picture must stay light.
  int count = u_realistic && over.side.a < 0.99 ? FACETS : 1;
  float level = levelFrom(distance) - (count > 1 ? FINER : 0.0);
  vec3 ray = seen.path / distance;
  // The pixel laid on the ground, longer the lower the slope is seen.
  float size = distance * u_pixelAngle / metresAt(seen.place);
  vec3 side = normalize(vec3(ray.y, -ray.x, 1e-6));
  vec3 top = cross(side, ray);
  vec2 along = (top - ray * dot(top, ground.normal) / min(dot(ray, ground.normal), -0.12)).xy * size;

  // Leaves in front of the sun shine with the light that crosses them.
  float through = 0.35 * pow(max(dot(ray, sun), 0.0), 4.0);
  vec2 sum = vec2(0.0);
  float shown = 0.0;
  for (int i = 0; i < count; i++) {
    vec2 place = seen.place + along * ((float(i) + 0.5) / float(count) - 0.5) + side.xy * size * (count == 1 ? 0.0 : i % 2 == 0 ? -0.25 : 0.25);
    Ground facet = ground;
    if (count > 1) facet = slopeAt(ground, place, level);
    facet = under(facet, over);
    float surface = max(-dot(facet.normal, ray), 0.05) / max(facet.normal.z, 0.1);
    vec2 received = receivedBy(facet, sun);
    received.x += facet.light.r * facet.leaves * through;
    sum += received * surface;
    shown += surface;
  }
  return sum / shown;
}`;
