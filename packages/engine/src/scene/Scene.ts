import * as twgl from "twgl.js";
import { Buildings } from "./Buildings.ts";
import { Drape } from "./Drape.ts";
import { SceneLayer } from "./GroundLayer.ts";
import { createProgram } from "./programs.ts";
import { skyFragmentShader, skyVertexShader } from "./sceneShaders.ts";
import { withoutCorners } from "./square.ts";

/**
 * Draws the ground, what stands on it, then the sky where nothing hides it. Each pixel gets its
 * final color at once.
 */
export class Scene extends SceneLayer {
  readonly id = "scene";
  readonly renderingMode = "3d";

  private drape!: Drape;
  private buildings!: Buildings;
  private sky!: twgl.ProgramInfo;

  protected prepare(gl: WebGL2RenderingContext) {
    const { map, ground } = this;
    this.drape = new Drape(map, gl, ground);
    this.buildings = new Buildings(gl, ground.source, () => map.triggerRepaint());
    this.sky = createProgram(gl, [skyVertexShader, skyFragmentShader]);
  }

  protected draw(gl: WebGL2RenderingContext) {
    const {
      ground,
      ground: { view, uniforms },
    } = this;
    this.drape.draw(view, {
      ...uniforms,
      ...ground.covered(view),
      ...ground.forecast.uniformsFor(ground.look),
    });
    this.buildings.draw(view, uniforms, ground.range);
    gl.useProgram(this.sky.program);
    gl.bindVertexArray(withoutCorners(gl));
    gl.depthMask(false);
    twgl.setUniforms(this.sky, uniforms);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.depthMask(true);
  }
}
