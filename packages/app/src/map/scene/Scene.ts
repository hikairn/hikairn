import type { CustomLayerInterface, CustomRenderMethodInput, Map as MapLibre } from "maplibre-gl";
import * as twgl from "twgl.js";
import { airShader } from "./air.ts";
import { cloudShader, cloudUniforms, createClouds } from "./clouds.ts";
import { fadeShader, fadeUniforms, SETTLED } from "./fade.ts";
import type { Ground } from "./Ground.ts";
import { lightShader } from "./light.ts";
import { createFrame, deleteFrame, type Frame } from "./pictures.ts";
import { sharpenShader } from "./sharpen.ts";
import { square } from "./square.ts";
import { Trees } from "./Trees.ts";
import { type View, viewOf, viewShader } from "./view.ts";
import { waterShader, waterUniforms } from "./water.ts";

/**
 * Lights what the map has drawn so far, whether photos or colours: the sun, the sky and the air in between.
 * Everything is worked out for each pixel of the screen, from its place in the world.
 */
const sceneShader = `#version 300 es
precision highp float;
precision highp int;
in vec2 v_place;
uniform sampler2D u_colours;
uniform highp sampler2D u_depths;
uniform float u_depthRange;
uniform float u_airLight;
uniform float u_gain;
out vec4 colour;
${lightShader}
${viewShader}
${airShader}
${cloudShader}

/** Colours of the map before any light. Longer exposed, dark ones get lighter while white stays white. */
vec3 coloursAt(vec2 screen) {
  vec3 own = pow(textureLod(u_colours, screen, 0.0).rgb, vec3(2.2));
  return own * u_gain / (1.0 + (u_gain - 1.0) * own);
}
${waterShader}
${fadeShader}

const vec3 SPACE = vec3(0.002);

/** Keeps bright places from burning out, as film does. */
vec3 film(vec3 light) {
  return mix(light, 0.4 + 0.6 * tanh((light - 0.4) / 0.6), step(0.4, light));
}

void main() {
  float depth = textureLod(u_depths, v_place, 0.0).r;
  bool onGround = depth < 1.0;
  Seen seen = lookAt(vec3(v_place, onGround ? min(depth / u_depthRange, 1.0) : 1.0) * 2.0 - 1.0);
  vec3 sun = sunAt(seen.place);
  vec3 ambient = lightOf(sun, 1.0);
  vec3 lit = SPACE;
  Air air;
  if (onGround) {
    float level = levelFrom(length(seen.path));
    Ground ground = groundAt(seen.place, level);
    ground.light.r *= sunUnderClouds(seen.place, seen.height, sun, length(seen.path) * u_pixelAngle);
    vec3 own = coloursAt(v_place);
    // Old light tints the glaciers of the photos green and blue.
    float grey = dot(own, vec3(0.21, 0.72, 0.07));
    own = mix(own, grey * vec3(0.97, 1.0, 1.04), 0.8 * ground.cover.b);
    lit = own * lightOn(ground, sun);
    float water = smoothstep(0.35, 0.65, ground.cover.r);
    if (water > 0.0) lit = mix(lit, waterSeen(lit, seen, ground, level, sun, ambient), water);
    air = airBefore(seen, sun, ambient);
  } else air = throughClouds(airBeyond(seen, sun, ambient), u_eyeFlat.xy, seen.eyeHeight, normalize(seen.path), sun, ambient);
  lit = lit * air.clear + air.light * u_airLight;
  colour = vec4(fadeIn(pow(film(lit), vec3(1.0 / 2.2)), seen), 1.0);
}`;

const screenShader = `#version 300 es
precision highp float;
precision highp int;
uniform sampler2D u_lit;
out vec4 colour;
${sharpenShader}

void main() {
  // A little noise hides the steps between close shades of the sky.
  float noise = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5;
  colour = vec4(sharpAt(u_lit, ivec2(gl_FragCoord.xy)) + noise / 255.0, 1.0);
}`;

export class Scene implements CustomLayerInterface {
  readonly id = "scene";
  readonly type = "custom";
  readonly renderingMode = "3d";

  private map!: MapLibre;
  private program!: twgl.ProgramInfo;
  private screen!: twgl.ProgramInfo;
  private vertices!: WebGLVertexArrayObject;
  private clouds!: WebGLTexture;
  /** The frame being drawn, then the one before. */
  private frames: Frame[] = [];
  private size = "";
  private before: { view: View; at: number } | null = null;
  /** When the map last changed. */
  private changed = 0;
  private ground: Ground;
  private trees!: Trees;
  /** Share of the depth given to the ground, which depends on the number of layers. Asking for it stops the graphics card. */
  private depthRange = 0;

  constructor(ground: Ground) {
    this.ground = ground;
  }

  onAdd(map: MapLibre, gl: WebGL2RenderingContext) {
    this.map = map;
    this.ground.start(map, gl);
    this.program = twgl.createProgramInfo(gl as unknown as WebGLRenderingContext, [square, sceneShader]);
    this.screen = twgl.createProgramInfo(gl as unknown as WebGLRenderingContext, [square, screenShader]);
    this.vertices = gl.createVertexArray();
    this.trees = new Trees(gl, this.ground);
    this.clouds = createClouds(gl);
    map.on("styledata", this.forgetDepth);
    map.on("move", this.noteChange);
    map.on("data", this.noteChange);
  }

  private forgetDepth = () => void (this.depthRange = 0);
  private noteChange = () => void (this.changed = performance.now());

  onRemove(map: MapLibre, gl: WebGL2RenderingContext) {
    map.off("styledata", this.forgetDepth);
    map.off("move", this.noteChange);
    map.off("data", this.noteChange);
    this.free(gl);
    this.trees.delete();
    for (const { program } of [this.program, this.screen]) gl.deleteProgram(program);
    gl.deleteVertexArray(this.vertices);
    gl.deleteTexture(this.clouds);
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
    this.depthRange ||= gl.getParameter(gl.DEPTH_RANGE)[1];
    const { drawingBufferWidth: width, drawingBufferHeight: height } = gl;
    if (this.size !== `${width}/${height}`) {
      this.free(gl);
      this.frames = [0, 1].map(() => createFrame(gl, width, height));
      this.size = `${width}/${height}`;
    }
    const [{ drawn, lit }, past] = this.frames;
    const view = viewOf(this.map, input);
    const copy = (source: WebGLFramebuffer | null, target: WebGLFramebuffer, buffers: number) => {
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, source);
      gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, target);
      gl.blitFramebuffer(0, 0, width, height, 0, 0, width, height, buffers, gl.NEAREST);
    };
    copy(null, drawn.framebuffer, gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    if (this.trees.visible(view)) {
      // They stay out of the depth of the map, as only the ground may hide a trail.
      copy(drawn.framebuffer, lit.framebuffer, gl.COLOR_BUFFER_BIT);
      gl.bindFramebuffer(gl.FRAMEBUFFER, drawn.framebuffer);
      this.trees.draw(view, lit.colours);
    }
    const now = performance.now();

    gl.bindFramebuffer(gl.FRAMEBUFFER, lit.framebuffer);
    gl.useProgram(this.program.program);
    gl.bindVertexArray(this.vertices);
    for (const test of [gl.DEPTH_TEST, gl.STENCIL_TEST, gl.CULL_FACE, gl.BLEND]) gl.disable(test);
    gl.depthMask(false);
    twgl.setUniforms(this.program, {
      ...this.ground.uniforms(view.origin), ...view.uniforms, ...waterUniforms(view.origin), ...cloudUniforms(view.origin, this.clouds),
      ...fadeUniforms(view, this.before && this.before.view, now - (this.before?.at ?? 0)), u_litBefore: past.lit.colours, u_depthsBefore: past.drawn.depths,
      u_colours: drawn.colours, u_depths: drawn.depths, u_depthRange: this.depthRange,
    });
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.useProgram(this.screen.program);
    twgl.setUniforms(this.screen, { u_lit: lit.colours });
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.bindVertexArray(null);
    gl.depthMask(true);

    this.frames.reverse();
    this.before = { view, at: now };
    // The map stops drawing once it is still, which would freeze what is coming in.
    if (now - Math.max(this.changed, this.ground.changed) < SETTLED) this.map.triggerRepaint();
  }
}
