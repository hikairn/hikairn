/** Covers the whole target with one square. */
export const square = `#version 300 es
out vec2 v_place;
void main() {
  vec2 corner = vec2(gl_VertexID % 2, gl_VertexID / 2);
  v_place = corner;
  gl_Position = vec4(corner * 2.0 - 1.0, 0.0, 1.0);
}`;
