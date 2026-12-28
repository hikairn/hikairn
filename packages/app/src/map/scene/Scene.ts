import type { CustomLayerInterface, CustomRenderMethodInput, Map as MapLibre } from "maplibre-gl";
import * as twgl from "twgl.js";
import { skyAndAirShader } from "./air.ts";
import { cloudShader, cloudUniforms, createClouds } from "./clouds.ts";
import { Contact, contactLightShader } from "./contact.ts";
import { fadeShader, fadeUniforms, SETTLED } from "./fade.ts";
import type { Ground } from "./Ground.ts";
import { createGrain, grainShader, grainUniforms } from "./grain.ts";
import { ceilingShader } from "./groundShaders.ts";
import { lightShader } from "./light.ts";
import { createFrame, deleteFrame, type Frame } from "./pictures.ts";
import { sharpenShader } from "./sharpen.ts";
import { drawSquare, square } from "./square.ts";
import { Trees } from "./Trees.ts";
import { FAR, treeShader } from "./treeShaders.ts";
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
uniform sampler2D u_shapes;
uniform float u_depthRange;
uniform float u_gain;
/** Whether matter, close shadows, clouds and reflections are worked out. */
uniform bool u_realistic;
out vec4 colour;
${treeShader}
${lightShader}
${ceilingShader}
${viewShader}
${skyAndAirShader}
${cloudShader}

/** Colours of the map before any light. Longer exposed, dark ones get lighter while white stays white. */
vec3 coloursAt(vec2 screen) {
  vec3 own = pow(textureLod(u_colours, screen, 0.0).rgb, vec3(2.2));
  return own * u_gain / (1.0 + (u_gain - 1.0) * own);
}
${waterShader}
${fadeShader}
${contactLightShader}
${grainShader}

/**
 * Gives matter to a point of the ground. A photo taken from above stretches along steep slopes, so its colours are averaged
 * there on both sides, and the grain brings the detail back.
 */
vec3 matterAt(vec3 own, vec2 place, float height, float distance, inout Ground ground) {
  float metres = metresAt(place);
  float steep = 1.0 - smoothstep(0.55, 0.85, ground.normal.z);
  if (steep > 0.0) {
    vec2 across = normalize(vec2(-ground.normal.y, ground.normal.x)) * (1.0 / ground.normal.z) * 0.8 / metres;
    vec4 sum = vec4(own, 1.0);
    for (int i = 0; i < 8; i++) {
      vec4 point = screenOf(place + across * (float(i / 2) + 1.0) * (i % 2 == 0 ? 1.0 : -1.0), height);
      vec2 screen = point.xy / point.w * 0.5 + 0.5;
      if (textureLod(u_depths, screen, 0.0).r < u_depthRange) sum += vec4(coloursAt(screen), 1.0);
    }
    own = mix(own, sum.rgb / sum.a, steep);
  }
  vec4 grain = grainAt(place, height, metres, steep, 1.5 * distance * u_pixelAngle);
  // Rock is rougher than grass, and snow is smooth.
  float rough = mix(0.45, 1.0, steep) * (1.0 - 0.8 * ground.cover.b) * (1.0 - smoothstep(0.2, 0.5, ground.cover.r));
  ground.normal = normalize(ground.normal - mix(1.1, 1.7, steep) * rough * grain.xyz);
  // A photo shows the top of a wood. Under its trees, the ground is in their shade.
  float under = ground.cover.g * leafy(textureLod(u_colours, v_place, 0.0).rgb) * (1.0 - smoothstep(0.6, 1.0, distance / ${FAR.toFixed(1)}));
  return own * max(1.0 + mix(1.0, 1.7, steep) * rough * grain.w, 0.2) * (1.0 - 0.72 * under);
}

const vec3 SPACE = vec3(0.002);

/** Half the angle of the sun in the sky. */
const float SUN_ANGLE = 0.00465;

vec3 sunSeen(vec3 ray, vec3 sun, float height) {
  // From space, a pixel can be larger than the sun.
  float inside = 1.0 - smoothstep(SUN_ANGLE, SUN_ANGLE + 1.5 * u_pixelAngle, length(ray - sun));
  return sunThrough(height, ray.z) * inside * 20.0 * u_airShown;
}

/**
 * Keeps colours true and only holds back the brightest, as Khronos PBR Neutral, https://github.com/KhronosGroup/ToneMapping.
 * Its first step is left out: it removes the shine of a smooth surface, which neither photos nor drawn maps have.
 */
vec3 toneOf(vec3 light) {
  const float START = 0.76;
  float peak = max(light.r, max(light.g, light.b));
  if (peak < START) return light;
  float held = 1.0 - (1.0 - START) * (1.0 - START) / (peak + 1.0 - 2.0 * START);
  light *= held / peak;
  return mix(vec3(held), light, 1.0 / (0.15 * (peak - held) + 1.0));
}

/** Colours of a light on the screen. */
vec3 coloursOf(vec3 light) { return pow(toneOf(light), vec3(1.0 / 2.2)); }

void main() {
  float depth = textureLod(u_depths, v_place, 0.0).r;
  vec3 lit;
  if (depth < 1.0) {
    vec3 point = vec3(v_place, min(depth / u_depthRange, 1.0));
    Seen seen = lookAt(point * 2.0 - 1.0);
    vec3 sun = sunAt(seen.place);
    float distance = length(seen.path);
    float level = levelFrom(distance);
    Ground ground = groundAt(seen.place, level);
    vec4 leaf = textureLod(u_shapes, v_place, 0.0);
    bool close = u_realistic && u_round == 0.0;
    vec2 contact = close ? contactAt(v_place, dot(seen.path, u_rays[2])) : vec2(1.0);
    if (leaf.a > 0.0) {
      // The trees and the mountains around only hide the sun from the lowest leaves.
      float reached = smoothstep(-4.0, 4.0, seen.height - ceilingAt(seen.place, 0));
      ground.light.r = mix(ground.light.r, reached, leaf.a);
      ground.normal = normalize(mix(ground.normal, leaf.rgb * 2.0 - 1.0, leaf.a));
      ground.leaves = leaf.a;
    }
    ground.light *= contact;
    if (u_realistic) ground.light.r *= sunUnderClouds(seen.place, seen.height, sun, distance * u_pixelAngle);
    vec3 own = coloursAt(v_place);
    // Old light tints the glaciers of the photos green and blue.
    float grey = dot(own, vec3(0.21, 0.72, 0.07));
    own = mix(own, grey * vec3(0.97, 1.0, 1.04), 0.8 * ground.cover.b);
    if (close && leaf.a < 1.0) own = mix(matterAt(own, seen.place, seen.height, distance, ground), own, leaf.a);
    lit = own * lightOn(ground, seen.height, sun);
    float water = smoothstep(0.35, 0.65, ground.cover.r);
    if (u_realistic && water > 0.0) lit = mix(lit, waterSeen(lit, seen, ground, level, sun), water);
    lit = fadeIn(coloursOf(throughAir(lit, v_place, distance)), point, seen);
  } else {
    vec3 ray = normalize(u_rays * vec3(v_place * 2.0 - 1.0, 1.0));
    vec3 sun = sunAt(u_eyePlace);
    lit = SPACE + sunSeen(ray, sun, u_eyeHeight) + skySeen(ray, sun, true);
    lit = coloursOf(u_realistic ? throughClouds(lit, u_eyePlace, u_eyeHeight, ray, sun) : lit);
  }
  colour = vec4(lit, 1.0);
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
  private clouds!: WebGLTexture;
  private grain!: WebGLTexture;
  private contact?: Contact;
  /** The frame being drawn, then the one before. */
  private frames: Frame[] = [];
  private size = "";
  private before: { view: View; at: number } | null = null;
  /** When the map last changed. */
  private changed = 0;
  private realistic = true;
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
    this.trees = new Trees(gl, this.ground);
    this.clouds = createClouds(gl);
    this.grain = createGrain(gl);
    map.on("styledata", this.forgetDepth);
    map.on("move", this.noteChange);
    map.on("data", this.noteChange);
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

  onRemove(map: MapLibre, gl: WebGL2RenderingContext) {
    map.off("styledata", this.forgetDepth);
    map.off("move", this.noteChange);
    map.off("data", this.noteChange);
    this.free(gl);
    this.trees.delete();
    for (const { program } of [this.program, this.screen]) gl.deleteProgram(program);
    gl.deleteTexture(this.clouds);
    gl.deleteTexture(this.grain);
  }

  private free(gl: WebGL2RenderingContext) {
    for (const frame of this.frames.splice(0)) deleteFrame(gl, frame);
    this.contact?.delete();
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
      this.contact = new Contact(gl, width, height);
      this.size = `${width}/${height}`;
    }
    const [{ drawn, lit }, past] = this.frames;
    const view = viewOf(this.map, input);
    const copy = (source: WebGLFramebuffer | null, target: WebGLFramebuffer) => {
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, source);
      gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, target);
      gl.blitFramebuffer(0, 0, width, height, 0, 0, width, height, gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT, gl.NEAREST);
    };
    copy(null, drawn.framebuffer);
    gl.bindFramebuffer(gl.FRAMEBUFFER, drawn.framebuffer);
    gl.colorMask(true, true, true, true);
    gl.clearBufferfv(gl.COLOR, 1, [0, 0, 0, 0]);
    if (this.realistic && this.trees.visible(view, this.refresh)) {
      // They stay out of the depth of the map, as only the ground may hide a trail.
      copy(drawn.framebuffer, lit.framebuffer);
      gl.bindFramebuffer(gl.FRAMEBUFFER, drawn.framebuffer);
      this.trees.draw(view, lit, this.depthRange);
    }
    const now = performance.now();

    const ground = this.ground.uniforms(view.origin);
    const air = this.ground.air.look(view, ground);
    // On the globe, nothing is close enough.
    const contact = this.realistic && !view.uniforms.u_round ? this.contact!.look(view, drawn.depths, this.depthRange, ground.u_sunSide) : this.contact!.last();
    gl.viewport(0, 0, width, height);
    gl.bindFramebuffer(gl.FRAMEBUFFER, lit.framebuffer);
    drawSquare(gl, this.program, {
      ...ground, ...view.uniforms, ...air, ...waterUniforms(view.origin), ...cloudUniforms(view.origin, this.clouds), ...contact, ...grainUniforms(view.origin, this.grain),
      ...fadeUniforms(view, this.before && this.before.view, now - (this.before?.at ?? 0)), u_litBefore: past.lit.colours, u_depthsBefore: past.drawn.depths,
      u_colours: drawn.colours, u_depths: drawn.depths, u_shapes: drawn.shapes, u_realistic: this.realistic, u_depthRange: this.depthRange,
    });
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    drawSquare(gl, this.screen, { u_lit: lit.colours });

    this.frames.reverse();
    this.before = { view, at: now };
    // The map stops drawing once it is still, which would freeze what is coming in.
    if (now - Math.max(this.changed, this.ground.changed) < SETTLED) this.map.triggerRepaint();
  }
}
