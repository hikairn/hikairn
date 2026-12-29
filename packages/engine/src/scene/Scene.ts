import type { CustomRenderMethodInput } from "maplibre-gl";
import * as twgl from "twgl.js";
import { Buildings } from "./Buildings.ts";
import { cloudUniforms, createCloudProgram, drawClouds } from "./clouds.ts";
import { Drape } from "./Drape.ts";
import { SceneLayer } from "./GroundLayer.ts";
import { createProgram } from "./programs.ts";
import { skyFragmentShader, skyVertexShader } from "./sceneShaders.ts";
import { withoutCorners } from "./square.ts";
import { viewOf } from "./view.ts";

/** Draws the ground, what stands on it, then the sky where nothing hides it. Each pixel gets its final colour at once. */
export class Scene extends SceneLayer {
  readonly id = "scene";
  readonly renderingMode = "3d";

  private drape!: Drape;
  private buildings!: Buildings;
  private sky!: twgl.ProgramInfo;
  private cloudProgram!: twgl.ProgramInfo;
  private clouds?: WebGLTexture;

  protected prepare(gl: WebGL2RenderingContext) {
    const { map, ground } = this;
    this.drape = new Drape(map, gl, ground);
    this.buildings = new Buildings(gl, ground.source, () => map.triggerRepaint());
    this.sky = createProgram(gl, [skyVertexShader, skyFragmentShader]);
    super.prepare(gl);
    this.cloudProgram = createCloudProgram(gl);
    this.clouds = undefined;
  }

  prerender(gl: WebGL2RenderingContext, input: CustomRenderMethodInput) {
    super.prerender(gl, input);
    if (this.ground.ready) this.clouds ??= drawClouds(gl, this.cloudProgram);
  }

  protected draw(gl: WebGL2RenderingContext, input: CustomRenderMethodInput) {
    const { map, ground } = this;
    const view = viewOf(map, input);
    const uniforms = { ...ground.uniforms(view.origin), ...view.uniforms, ...ground.sky };
    this.drape.draw(view, { ...uniforms, ...this.cover.look(view, map.getZoom()) });
    this.buildings.draw(view, uniforms, ground.range);
    gl.useProgram(this.sky.program);
    gl.bindVertexArray(withoutCorners(gl));
    gl.depthMask(false);
    twgl.setUniforms(this.sky, { ...uniforms, ...cloudUniforms(view.origin, this.clouds!) });
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.depthMask(true);
  }
}
