/** Lakes and seas are still: they keep the colour of the map, and mirror the sky as much as they are seen from the side. */
export const waterShader = `
/** Lays the sky over the light that water sends back. \`share\` is how much of the pixel is water. */
vec3 underSky(vec3 light, float share, vec3 ray, vec3 sun) {
  if (share == 0.0) return light;
  float mirrored = share * (0.02 + 0.98 * pow(1.0 - clamp(-ray.z, 0.0, 1.0), 5.0));
  return mix(light, skySeen(vec3(ray.xy, max(-ray.z, 0.01)), sun, false), mirrored);
}`;
