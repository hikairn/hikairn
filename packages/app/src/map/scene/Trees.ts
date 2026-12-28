import * as twgl from "twgl.js";
import type { Ground } from "./Ground.ts";
import { groundShader } from "./groundShaders.ts";
import { coverShader } from "./light.ts";
import type { Picture } from "./pictures.ts";
import { projectShader, type View } from "./view.ts";

/** Trees stand on two grids fixed to the world: every tree close to the eye, then larger ones for a few. */
const GRIDS = [
  { cells: 2 ** 22, across: 180, sides: 6, rings: [0, 0.12, 0.3, 0.55, 1], size: 1 },
  { cells: 2 ** 21, across: 300, sides: 4, rings: [0, 0.2, 1], size: 1.55 },
];
/** Beyond this distance in metres, trees are a few pixels high and the photo is enough. */
const FAR = 3000;

const treeShader = `#version 300 es
precision highp float;
precision highp int;
/** Turn around the trunk, height from 0 to 1. */
in vec2 a_point;
uniform sampler2D u_colours;
uniform highp sampler2D u_depths;
uniform float u_depthRange;
uniform ivec2 u_first;
uniform vec2 u_start;
uniform float u_cell;
uniform int u_across;
uniform float u_size;
/** Distances between which the trees of this grid grow, then shrink. */
uniform vec4 u_range;
uniform vec3 u_eye;
uniform vec3 u_sunSide;
/** Usual colour of woods. */
uniform vec3 u_wood;
out vec3 v_colour;

/** Brightness of the palest trees. */
const float LEAVES = 0.68;
${groundShader}
${coverShader}
${projectShader}

float brightnessOf(vec3 colour) { return dot(colour, vec3(0.3, 0.59, 0.11)); }

vec4 random(ivec2 cell) {
  uvec2 seed = uvec2(cell) * uvec2(1597334677u, 3812015801u);
  uint mixed = (seed.x ^ seed.y) * 1597334677u;
  return vec4((uvec4(mixed) * uvec4(1u, 48271u, 69621u, 39373u)) >> 16) / 65536.0;
}

void main() {
  gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  ivec2 local = ivec2(gl_InstanceID % u_across, gl_InstanceID / u_across);
  vec4 chance = random(u_first + local);
  vec2 place = u_start + (vec2(local) + 0.15 + 0.7 * chance.xy) * u_cell;
  float metres = metresAt(place);
  if (coverIn(place, 0).g < 0.5) return;
  float height = groundHeight(place, 0);
  float distance = length(vec3((place - u_eye.xy) * metres, height - u_eye.z));
  float grown = smoothstep(u_range.x, u_range.y, distance) * (1.0 - smoothstep(u_range.z, u_range.w, distance));
  if (grown < 0.05) return;

  vec4 foot = screenOf(place, height);
  vec2 screen = foot.xy / foot.w * 0.5 + 0.5;
  if (foot.w <= 0.0 || screen.x < -0.05 || screen.x > 1.05 || screen.y < -0.3 || screen.y > 1.05) return;
  // The colour of the ground around, so that a tree keeps the shade the photo gives to its wood.
  vec2 around = vec2(5.0, 2.5) / foot.w * vec2(u_toFlat[0][0], u_toFlat[1][1]) / metres;
  around = clamp(abs(around), vec2(0.0005), vec2(0.01));
  vec3 own = 0.25 * (textureLod(u_colours, screen + around, 0.0).rgb + textureLod(u_colours, screen - around, 0.0).rgb
    + textureLod(u_colours, screen + around * vec2(1.0, -1.0), 0.0).rgb + textureLod(u_colours, screen - around * vec2(1.0, -1.0), 0.0).rgb);
  // When a ridge hides the foot of a tree, what the screen shows there is not its ground.
  float shown = textureLod(u_depths, screen, 0.0).r / u_depthRange;
  float hidden = smoothstep(1.002, 1.01, (1.0 - shown) / (0.5 - 0.5 * foot.z / foot.w));
  own = mix(own, u_wood, hidden);
  // Clearings, tracks and rocks inside a wood have no tree.
  float brightness = brightnessOf(own);
  if (own.g < own.r * 0.97 || brightness > min(2.0 * brightnessOf(u_wood), 0.9)) return;

  // Conifers higher up, round trees below, and both in between. The limit comes down away from the tropics.
  float conifers = clamp((height - 2100.0 + 28.0 * abs(degrees(atan(sinh(stretchedLatitude(place)))))) / 700.0 + chance.z, 0.0, 1.0);
  bool conifer = conifers > 0.5;
  float tall = (conifer ? 17.0 : 13.0) * (0.65 + 0.6 * chance.w) * u_size * grown;
  float t = a_point.y;
  float wide = conifer ? 0.2 * (1.0 - t) * step(0.01, t) + 0.015 : 0.36 * sqrt(max(1.0 - pow(2.0 * t - 1.05, 2.0), 0.0));
  float angle = a_point.x + chance.x * 6.28;
  vec2 side = vec2(cos(angle), sin(angle));
  place += side * wide * tall / metres;
  gl_Position = screenOf(place, height + t * tall);

  // Leaves hide the light from those below, and the side of the sun is brighter.
  float facing = dot(side, u_sunSide.xy) * (conifer ? 0.8 : sqrt(max(1.0 - t, 0.0)));
  float light = mix(0.5, 1.2, t) * (1.0 + 0.4 * facing) * (0.88 + 0.24 * chance.y);
  // Light crosses many leaves before it comes out, so a tree is never as pale as the colour of a wood on a drawn map.
  v_colour = pow(own, vec3(max(log(LEAVES) / log(brightness), 1.0))) * light;
}`;

const colourShader = `#version 300 es
precision mediump float;
in vec3 v_colour;
out vec4 colour;
void main() { colour = vec4(v_colour, 1.0); }`;

/** Triangles around a trunk, from ring to ring. */
function treeMesh(sides: number, rings: number[]) {
  const points: number[] = [];
  for (let ring = 1; ring < rings.length; ring++) {
    const [low, high] = [rings[ring - 1], rings[ring]];
    for (let side = 0; side < sides; side++) {
      const [left, right] = [side, side + 1].map((turn) => (turn * 2 * Math.PI) / sides);
      points.push(left, low, right, low, right, high);
      // The top is a single point.
      if (ring < rings.length - 1) points.push(left, low, right, high, left, high);
    }
  }
  return points;
}

/** Woods in relief close to the eye. They are drawn on the map before it is lit, so they get the same light as the ground. */
export class Trees {
  private program: twgl.ProgramInfo;
  private meshes: { buffers: twgl.BufferInfo; vertices: twgl.VertexArrayInfo }[];
  private gl: WebGL2RenderingContext;
  private ground: Ground;

  constructor(gl: WebGL2RenderingContext, ground: Ground) {
    this.gl = gl;
    this.ground = ground;
    const context = gl as unknown as WebGLRenderingContext;
    this.program = twgl.createProgramInfo(context, [treeShader, colourShader]);
    this.meshes = GRIDS.map(({ sides, rings }) => {
      const buffers = twgl.createBufferInfoFromArrays(context, { a_point: { numComponents: 2, data: treeMesh(sides, rings) } });
      return { buffers, vertices: twgl.createVertexArrayInfo(context, this.program, buffers) };
    });
  }

  /** Whether the eye is close enough to the ground to see any. */
  visible = ({ uniforms: { u_reach, u_metres, u_round } }: View) => u_round === 0 && u_reach * u_metres < FAR;

  /** Draws over a picture, from a copy of its colours and depths. */
  draw({ origin, uniforms }: View, { colours, depths }: Picture, depthRange: number) {
    const { gl } = this;
    const [x, y, z] = uniforms.u_eyeFlat;
    const eye = [x, y, z * uniforms.u_metres];
    const ground = this.ground.uniforms(origin);
    gl.useProgram(this.program.program);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
    gl.disable(gl.CULL_FACE);
    const away = Math.hypot(x, y) || 1;
    GRIDS.forEach(({ cells, across, size }, i) => {
      const cell = 1 / cells;
      const wide = (across * cell) / 2;
      // The grid lies ahead of the eye, towards the centre of the view.
      const ahead = Math.min(away, wide * 0.8) / away;
      const first = [x, y].map((place, axis) => Math.round((origin[axis] + place * (1 - ahead)) * cells) - across / 2);
      const near = wide * uniforms.u_metres;
      const last = (GRIDS[0].across / GRIDS[0].cells / 2) * uniforms.u_metres;
      twgl.setUniforms(this.program, {
        ...ground, ...uniforms, u_colours: colours, u_depths: depths, u_depthRange: depthRange, u_eye: eye,
        u_first: first, u_start: first.map((place, axis) => place * cell - origin[axis]), u_cell: cell, u_across: across, u_size: size,
        u_range: i ? [last * 0.75, last, FAR * 0.7, FAR] : [-1, 0, near * 0.85, near * 1.15],
      });
      const { vertices } = this.meshes[i];
      gl.bindVertexArray(vertices.vertexArrayObject!);
      gl.drawArraysInstanced(gl.TRIANGLES, 0, vertices.numElements, across * across);
    });
    gl.bindVertexArray(null);
  }

  delete() {
    for (const { buffers, vertices } of this.meshes) {
      this.gl.deleteBuffer(buffers.attribs!.a_point.buffer);
      this.gl.deleteVertexArray(vertices.vertexArrayObject!);
    }
    this.gl.deleteProgram(this.program.program);
  }
}
