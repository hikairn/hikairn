import { airShader } from "./airShaders.ts";
import { receivedShader, sunShader } from "./groundShaders.ts";

/** Reads what the ground receives, and turns it into light. */
export const lightShader = `
${airShader}
${sunShader}
${receivedShader}

/** Light of these shares, 1 being open flat ground in the usual light. */
vec3 lightOf(vec2 received, float height, vec3 sun) {
  return sunLight(height, sun) * received.x + skyLight(height, sun) * received.y;
}`;
