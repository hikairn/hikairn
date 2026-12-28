/** Reads what the map has drawn. */
export const mapShader = `
uniform sampler2D u_colours;
uniform highp sampler2D u_depths;
uniform float u_depthRange;
/** Colour of the ground where the map paints nothing. */
uniform vec3 u_bare;

/** Light that a colour sends back, for each part of what it gets. */
vec3 reflectedBy(vec3 colour) { return pow(colour, vec3(2.2)); }`;
