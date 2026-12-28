import type { ProgramInfo } from "twgl.js";
import { skyAndAirShader } from "./airShaders.ts";
import { cloudShader } from "./clouds.ts";
import { coverShader, groundShader } from "./groundShaders.ts";
import { lightShader } from "./light.ts";
import { mapShader } from "./mapShader.ts";
import { createTable, deleteTable, fillTable, type Table } from "./pictures.ts";
import { randomShader } from "./random.ts";
import { createSquareProgram } from "./square.ts";
import { viewShader } from "./view.ts";
import { ripplesShader, waterUniforms } from "./water.ts";

/**
 * What the water of a view reflects. It has its own shader because graphics cards take seconds to prepare a long one, but prepare
 * several at the same time.
 */
const mirrorShader = `#version 300 es
precision highp float;
precision highp int;
in vec2 v_place;
out vec4 mirrored;
${groundShader}
${coverShader}
${randomShader}
${lightShader}
${viewShader}
${skyAndAirShader}
${cloudShader}
${mapShader}
${ripplesShader}

void main() {
  mirrored = vec4(0.0);
  float depth = depthAt(v_place, textureLod(u_colours, v_place, 0.0).a);
  if (depth == 1.0) return;
  Seen seen = lookAt(vec3(v_place, min(depth / u_depthRange, 1.0)) * 2.0 - 1.0);
  float level = levelFrom(length(seen.path));
  if (coverAt(seen.place, level).r > 0.0) mirrored = reflectedAt(seen, level, sunAt(seen.place));
}`;

/** Reads what the water of a pixel reflects, and lays it over the light of the water itself. */
export const mirrorLightShader = `
uniform sampler2D u_mirrored;

vec3 mirroredOver(vec3 light) {
  vec4 mirrored = texelFetch(u_mirrored, ivec2(gl_FragCoord.xy), 0);
  return light * (1.0 - mirrored.a) + mirrored.rgb;
}`;

export class Mirror {
  private gl: WebGL2RenderingContext;
  private table?: Table;
  private program: ProgramInfo;

  constructor(gl: WebGL2RenderingContext) {
    this.gl = gl;
    this.program = createSquareProgram(gl, mirrorShader);
  }

  resize(width: number, height: number) {
    if (this.table) deleteTable(this.gl, this.table);
    this.table = createTable(this.gl, [width, height]);
  }

  /** Works out what the water of a view reflects, and gives what shaders need to read it. */
  look(origin: readonly number[], uniforms: object) {
    fillTable(this.gl, this.table!, this.program, { ...uniforms, ...waterUniforms(origin) });
    return this.last();
  }

  last = () => ({ u_mirrored: this.table!.texture });
}
