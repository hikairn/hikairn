import type { CustomLayerInterface, CustomRenderMethodInput, Map as MapLibre } from "maplibre-gl";
import * as twgl from "twgl.js";
import { Buildings } from "./Buildings.ts";
import { cloudUniforms, createCloudProgram, drawClouds } from "./clouds.ts";
import { Cover } from "./Cover.ts";
import { Drape } from "./Drape.ts";
import type { Ground } from "./Ground.ts";
import { createProgram } from "./programs.ts";
import { skyFragmentShader, skyVertexShader } from "./sceneShaders.ts";
import type { CoverSource } from "./source.ts";
import { viewOf } from "./view.ts";

/** Draws the ground, what stands on it, then the sky where nothing hides it. Each pixel gets its final colour at once. */
export class Scene implements CustomLayerInterface {
  readonly id = "scene";
  readonly type = "custom";
  readonly renderingMode = "3d";

  private map!: MapLibre;
  private gl?: WebGL2RenderingContext;
  private drape!: Drape;
  private buildings!: Buildings;
  private sky!: twgl.ProgramInfo;
  /** The sky reads no corner. */
  private nothing!: WebGLVertexArrayObject;
  private cloudProgram!: twgl.ProgramInfo;
  private clouds?: WebGLTexture;
  private cover?: Cover;
  private covering: CoverSource | null = null;
  private ground: Ground;

  constructor(ground: Ground) {
    this.ground = ground;
  }

  /** Lays a colour on the ground, or takes it away. */
  setCover(source: CoverSource | null) {
    this.covering = source;
    this.cover?.lay(source);
  }

  /** A new style takes the layer away and puts it back, so what it made lasts as long as the map. */
  onAdd(map: MapLibre, gl: WebGL2RenderingContext) {
    this.map = map;
    this.ground.start(map, gl);
    if (this.gl === gl) return;
    this.gl = gl;
    const repaint = () => map.triggerRepaint();
    this.drape = new Drape(map, gl, this.ground);
    this.buildings = new Buildings(gl, this.ground.source, repaint);
    this.sky = createProgram(gl, [skyVertexShader, skyFragmentShader]);
    this.nothing = gl.createVertexArray();
    this.cover = new Cover(gl, repaint);
    this.cover.lay(this.covering);
    this.cloudProgram = createCloudProgram(gl);
    this.clouds = undefined;
    map.getCanvas().style.opacity = "0";
  }

  prerender(_: WebGL2RenderingContext, input: CustomRenderMethodInput) {
    this.ground.update(input);
    if (this.ground.ready) this.clouds ??= drawClouds(this.gl!, this.cloudProgram);
  }

  render(gl: WebGL2RenderingContext, input: CustomRenderMethodInput) {
    const { map, ground } = this;
    if (!ground.ready) return;
    map.getCanvas().style.opacity = "";
    const view = viewOf(map, input);
    const uniforms = { ...ground.uniforms(view.origin), ...view.uniforms, ...ground.sky };
    // MapLibre leaves the picture of a tile as the target when it has just painted one.
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
    gl.disable(gl.BLEND);
    this.drape.draw(view, { ...uniforms, ...this.cover!.look(view, map.getZoom()) });
    this.buildings.draw(view, uniforms, ground.range);
    gl.useProgram(this.sky.program);
    gl.bindVertexArray(this.nothing);
    gl.depthMask(false);
    twgl.setUniforms(this.sky, { ...uniforms, ...cloudUniforms(view.origin, this.clouds!) });
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindVertexArray(null);
    gl.depthMask(true);
    gl.enable(gl.BLEND);
  }
}
