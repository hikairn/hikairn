/** The same number for the same cell of a grid, on every device. */
export const randomShader = `
uint mixedFrom(ivec2 cell) {
  uvec2 seed = uvec2(cell) * uvec2(1597334677u, 3812015801u);
  return (seed.x ^ seed.y) * 1597334677u;
}`;

/** Noise that changes from a pixel of the screen to the next, and averages out over a few of them. It is as much as a step between two shades, which it hides. */
export const pixelNoiseShader = `
float pixelNoise() { return (fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5) / 255.0; }`;
