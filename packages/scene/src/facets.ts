/** Levels between the usual one, of two pixels, and the one whose slopes are finer than a pixel. */
export const FINER = 1.5;

/**
 * Light of the ground in a pixel. From afar, a pixel holds many slopes, some in the sun and some in the shade, and shows the mean
 * of the light they send back. Lighting their mean slope instead would erase them, and leave far mountains looking blurred.
 */
export const facetsShader = `
/** What a pixel shows of a building: the side it turns, the share it takes, and the shares of the sun and of the sky that what is close leaves. */
struct Standing {
  vec4 side;
  vec2 contact;
};

Ground under(Ground ground, Standing over) {
  ground.light *= over.contact;
  ground.normal = normalize(ground.normal * (1.0 - over.side.a) + over.side.rgb * 2.0 - over.side.a);
  return ground;
}

/** Mean of what the slopes in a pixel receive, each counting for the surface that it turns to the eye. All have the same surroundings. */
vec2 receivedByFacets(Seen seen, Ground ground, float distance, Standing over, vec3 sun) {
  const int FACETS = 3;
  // One slope is enough for a wall or a roof.
  int count = over.side.a < 0.99 ? FACETS : 1;
  float level = levelFrom(distance) - (count > 1 ? ${FINER.toFixed(1)} : 0.0);
  vec3 ray = seen.path / distance;
  // The pixel laid on the ground, longer the lower the slope is seen.
  float size = distance * u_pixelAngle / metresAt(seen.place);
  vec3 side = normalize(vec3(ray.y, -ray.x, 1e-6));
  vec3 top = cross(side, ray);
  vec2 along = (top - ray * dot(top, ground.normal) / min(dot(ray, ground.normal), -0.12)).xy * size;

  vec2 sum = vec2(0.0);
  float shown = 0.0;
  for (int i = 0; i < count; i++) {
    vec2 place = seen.place + along * ((float(i) + 0.5) / float(count) - 0.5) + side.xy * size * (count == 1 ? 0.0 : 0.25 * float(i - 1));
    Ground facet = ground;
    if (count > 1) facet = slopeAt(ground, place, level);
    facet = under(facet, over);
    float surface = max(-dot(facet.normal, ray), 0.05) / max(facet.normal.z, 0.1);
    sum += receivedBy(facet, sun) * surface;
    shown += surface;
  }
  return sum / shown;
}`;
