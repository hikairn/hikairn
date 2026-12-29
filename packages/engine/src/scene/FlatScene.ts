import { cornerFrom, quartersOf } from "@hikairn/engine";
import type { CustomRenderMethodInput } from "maplibre-gl";
import * as twgl from "twgl.js";
import { SceneLayer } from "./GroundLayer.ts";
import { createTexture } from "./pictures.ts";
import { createProgram } from "./programs.ts";
import { flatVertexShader, groundFragmentShader } from "./sceneShaders.ts";
import { withoutCorners } from "./square.ts";
import { flatViewOf } from "./view.ts";

/** Gives the flat map the light, the contour lines and the cover of the ground in relief. MapLibre paints the map first, straight on the screen. */
export class FlatScene extends SceneLayer {
  readonly id = "flat-scene";
  readonly renderingMode = "2d";

  private program!: twgl.ProgramInfo;
  /** What MapLibre painted, as a shader cannot read the screen. */
  private painted?: WebGLTexture;
  private size = "";

  protected prepare(gl: WebGL2RenderingContext) {
    this.program = createProgram(gl, [flatVertexShader, groundFragmentShader(true)]);
    super.prepare(gl);
  }

  protected draw(gl: WebGL2RenderingContext, input: CustomRenderMethodInput) {
    const { map, ground, program } = this;
    this.readScreen(gl);
    const view = flatViewOf(map, input);
    const { origin } = view;
    gl.useProgram(program.program);
    gl.bindVertexArray(withoutCorners(gl));
    for (const test of [gl.DEPTH_TEST, gl.CULL_FACE]) gl.disable(test);
    twgl.setUniforms(program, { ...ground.uniforms(origin), ...view.uniforms, ...this.cover.look(view, map.getZoom()), u_painted: this.painted });
    for (const tile of ground.surface.tiles) {
      twgl.setUniforms(program, { u_tile: cornerFrom(origin, tile) });
      quartersOf(tile).forEach((quarter, i) => {
        twgl.setUniforms(program, { u_quarter: [i % 2, i >> 1], u_piece: ground.lightOf(tile, quarter) });
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      });
    }
  }

  private readScreen(gl: WebGL2RenderingContext) {
    const [width, height] = [gl.drawingBufferWidth, gl.drawingBufferHeight];
    const size = `${width}/${height}`;
    if (size !== this.size) {
      gl.deleteTexture(this.painted ?? null);
      this.painted = createTexture(gl, [width, height], { format: gl.RGBA8, filter: gl.NEAREST });
      this.size = size;
    }
    gl.bindTexture(gl.TEXTURE_2D, this.painted!);
    gl.copyTexSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 0, 0, width, height);
    gl.bindTexture(gl.TEXTURE_2D, null);
  }
}
