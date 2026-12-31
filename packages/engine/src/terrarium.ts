import { float } from "./shader.ts";

/**
 * Heights written as colors, as Mapterhorn and MapLibre do: meters for a step of red, green and
 * blue, then what is taken away.
 */
export const TERRARIUM = [256, 1, 1 / 256, 32768] as const;
/** Color of the level of the sea, each part from 0 to 1. */
export const SEA_LEVEL = [128 / 255, 0, 0, 1] as const;

const [RED, GREEN, BLUE, UNDER] = TERRARIUM.map(float);

export const terrariumShader = `
/** Height in meters written in a color. */
float heightOf(vec4 color) {
  return dot(color.rgb * 255.0, vec3(${RED}, ${GREEN}, ${BLUE})) - ${UNDER};
}

/** Color that a height is written as. */
vec4 colorOf(float height) {
  height += ${UNDER};
  return vec4(floor(height / ${RED}), mod(floor(height), ${RED}), floor(fract(height) / ${BLUE}),
    255.0) / 255.0;
}`;
