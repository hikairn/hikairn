import type { CustomLayerInterface, CustomRenderMethodInput, Map as MapLibre } from "maplibre-gl";
import type { ProgramInfo } from "twgl.js";
import { Buildings } from "./Buildings.ts";
import { cloudUniforms, createCloudProgram, drawClouds } from "./clouds.ts";
import { Contact } from "./contact.ts";
import { Exposure } from "./exposure.ts";
import { fadeUniforms, SETTLED } from "./fade.ts";
import type { Ground } from "./Ground.ts";
import { Lens } from "./lens.ts";
import { Mirror } from "./mirror.ts";
import { createFrame, deleteFrame, type Frame } from "./pictures.ts";
import { sceneShader, screenShader } from "./sceneShaders.ts";
import { slopesShader } from "./slopes.ts";
import { createSquareProgram, drawSquare } from "./square.ts";
import { Trees } from "./Trees.ts";
import { type View, viewOf } from "./view.ts";

/** Draws everything between the map and its trails: trees, light, water and sky. */
export class Scene implements CustomLayerInterface {
  readonly id = "scene";
  readonly type = "custom";
  readonly renderingMode = "3d";

  private map!: MapLibre;
  private gl?: WebGL2RenderingContext;
  private program!: ProgramInfo;
  private screen!: ProgramInfo;
  private slopes!: ProgramInfo;
  private cloudProgram!: ProgramInfo;
  private clouds?: WebGLTexture;
  private contact!: Contact;
  private mirror!: Mirror;
  private exposure!: Exposure;
  private lens!: Lens;
  /** The frame being drawn, then the one before. */
  private frames: Frame[] = [];
  private size = "";
  private before: { view: View; at: number } | null = null;
  /** When the map last changed. */
  private changed = 0;
  private realistic = true;
  private ground: Ground;
  private trees!: Trees;
  private buildings!: Buildings;
  /** Share of the depth given to the ground, which depends on the number of layers. Asking for it stops the graphics card. */
  private depthRange = 0;

  constructor(ground: Ground) {
    this.ground = ground;
  }

  onAdd(map: MapLibre, gl: WebGL2RenderingContext) {
    this.map = map;
    this.ground.start(map, gl);
    if (this.gl !== gl) this.start(gl);
    map.on("styledata", this.forgetDepth);
    map.on("move", this.noteChange);
    map.on("data", this.noteChange);
  }

  /** A new style takes the layer away and puts it back, so what it made lasts as long as the map. */
  private start(gl: WebGL2RenderingContext) {
    this.gl = gl;
    this.program = createSquareProgram(gl, sceneShader);
    this.screen = createSquareProgram(gl, screenShader);
    this.slopes = createSquareProgram(gl, slopesShader);
    this.trees = new Trees(gl);
    this.buildings = new Buildings(gl, this.ground.source);
    this.contact = new Contact(gl);
    this.mirror = new Mirror(gl);
    this.exposure = new Exposure(gl);
    this.lens = new Lens(gl);
    this.cloudProgram = createCloudProgram(gl);
    this.clouds = undefined;
    this.frames = [];
    this.size = "";
    this.before = null;
    this.map.getCanvas().style.opacity = "0";
  }

  setRealistic(realistic: boolean) {
    this.realistic = realistic;
    if (this.map) this.refresh();
  }

  private forgetDepth = () => void (this.depthRange = 0);
  private noteChange = () => void (this.changed = performance.now());
  private refresh = () => {
    this.noteChange();
    this.map.triggerRepaint();
  };

  onRemove(map: MapLibre) {
    map.off("styledata", this.forgetDepth);
    map.off("move", this.noteChange);
    map.off("data", this.noteChange);
  }

  private free(gl: WebGL2RenderingContext) {
    for (const frame of this.frames.splice(0)) deleteFrame(gl, frame);
    this.size = "";
    this.before = null;
  }

  prerender(_: WebGL2RenderingContext, { fov }: CustomRenderMethodInput) {
    this.ground.update(fov);
  }

  render(gl: WebGL2RenderingContext, input: CustomRenderMethodInput) {
    if (!this.ground.ready) return;
    this.clouds ??= drawClouds(gl, this.cloudProgram);
    this.map.getCanvas().style.opacity = "";
    this.depthRange ||= gl.getParameter(gl.DEPTH_RANGE)[1];
    const { drawingBufferWidth: width, drawingBufferHeight: height } = gl;
    if (this.size !== `${width}/${height}`) {
      this.free(gl);
      this.frames = [0, 1].map(() => createFrame(gl, width, height));
      this.contact.resize(width, height);
      this.mirror.resize(width, height);
      this.lens.resize(width, height);
      this.size = `${width}/${height}`;
    }
    const [{ drawn, lit }, past] = this.frames;
    const view = viewOf(this.map, input);
    const ground = this.ground.uniforms(view.origin);
    const copy = (source: WebGLFramebuffer | null, target: WebGLFramebuffer) => {
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, source);
      gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, target);
      gl.blitFramebuffer(0, 0, width, height, 0, 0, width, height, gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT, gl.NEAREST);
    };
    copy(null, drawn.framebuffer);
    gl.bindFramebuffer(gl.FRAMEBUFFER, drawn.framebuffer);
    gl.colorMask(true, true, true, true);
    gl.clearBufferfv(gl.COLOR, 1, [0, 0, 0, 0]);
    const standing = this.realistic && this.trees.standing(view, this.refresh);
    const { photos } = this.ground;
    // Trees and buildings are drawn over a copy, as they stay out of the depth of the map: only the ground may hide a trail.
    if (standing || photos) copy(drawn.framebuffer, lit.framebuffer);
    if (photos) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, lit.framebuffer);
      drawSquare(gl, this.slopes, { ...ground, ...view.uniforms, u_photo: photos, u_colours: drawn.colours, u_depths: drawn.depths, u_depthRange: this.depthRange });
      if (!standing) copy(lit.framebuffer, drawn.framebuffer);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, drawn.framebuffer);
    if (standing) {
      this.trees.draw(view, ground, lit, this.depthRange);
      this.buildings.draw(view, ground, lit, this.depthRange, this.refresh);
    }
    const now = performance.now();

    const air = this.ground.air.look(view, ground, this.realistic);
    const contact = standing ? this.contact.look(view, drawn.depths, drawn.shapes!, this.depthRange, ground.u_sunSide) : this.contact.last();
    const { exposure, changing } = this.exposure.follow(this.ground.usual(), this.realistic ? this.ground.closeness() : 0, now);
    this.ground.camera = { ...air, u_exposed: exposure, u_realistic: this.realistic };
    gl.bindTexture(gl.TEXTURE_2D, drawn.colours);
    gl.generateMipmap(gl.TEXTURE_2D);
    const uniforms = {
      ...ground, ...view.uniforms, ...this.ground.camera, ...cloudUniforms(view.origin, this.clouds),
      u_colours: drawn.colours, u_depths: drawn.depths, u_depthRange: this.depthRange,
    };
    const mirrored = this.realistic ? this.mirror.look(view.origin, uniforms) : this.mirror.last();
    gl.viewport(0, 0, width, height);
    gl.bindFramebuffer(gl.FRAMEBUFFER, lit.framebuffer);
    drawSquare(gl, this.program, {
      ...uniforms, ...contact, ...mirrored,
      ...fadeUniforms(view, this.before && this.before.view, now - (this.before?.at ?? 0)), u_litBefore: past.lit.colours, u_depthsBefore: past.drawn.depths,
      u_shapes: drawn.shapes, u_standing: standing,
    });
    const spread = this.lens.look(lit.colours, this.realistic);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, width, height);
    drawSquare(gl, this.screen, { u_lit: lit.colours, u_depths: drawn.depths, u_depthRange: this.depthRange, u_ahead: view.uniforms.u_ahead, ...spread });
    if (this.realistic) this.exposure.measure(lit.colours, now);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, width, height);

    this.frames.reverse();
    this.before = { view, at: now };
    // The map stops drawing once it is still, which would freeze what is coming in.
    if (changing || now - Math.max(this.changed, this.ground.changed) < SETTLED) this.map.triggerRepaint();
  }
}
