import type { ProgramInfo } from "twgl.js";
import { createTable, deleteTable, fillTable, type Table } from "./pictures.ts";
import { pixelNoiseShader } from "./random.ts";
import { createSquareProgram } from "./square.ts";
import type { View } from "./view.ts";

/** The light is looked for on half the pixels of the screen, in each direction. */
const COARSER = 2;

/** Points seen on the screen, in metres from the eye: east, south and up. */
const pointShader = `#version 300 es
precision highp float;
precision highp int;
uniform highp sampler2D u_depths;
uniform float u_depthRange;
uniform mat3 u_rays;
/** Turns a depth of the screen into metres ahead of the eye. */
uniform vec2 u_ahead;

float aheadAt(vec2 screen) { return 1.0 / (u_ahead.x * (textureLod(u_depths, screen, 0.0).r / u_depthRange * 2.0 - 1.0) + u_ahead.y); }
vec3 pointAt(vec2 screen) { return u_rays * vec3(screen * 2.0 - 1.0, 1.0) * aheadAt(screen); }`;

/**
 * What stands close to a point keeps some light from it. The shade of the relief is worked out beforehand, much finer than the triangles
 * that the map draws, so the screen only tells what the relief does not know: buildings. The distances grow with the view, so the rule holds everywhere.
 */
const contactShader = `${pointShader}
in vec2 v_place;
out vec4 light;
uniform mat3 u_toScreen;
uniform vec3 u_sun;
/** Buildings, above 0 in the pixels that show one. */
uniform sampler2D u_shapes;
${pixelNoiseShader}

const int SIDES = 12;
const int STEPS = 12;

void main() {
  if (textureLod(u_depths, v_place, 0.0).r >= u_depthRange) {
    light = vec4(1.0, 1.0, 1e6, 1.0);
    return;
  }
  vec2 size = vec2(textureSize(u_depths, 0));
  float ahead = aheadAt(v_place);
  float reach = 6.0 + 0.012 * ahead;
  float wide = min(reach / ahead / length(u_rays[1]) * 0.5, 0.2);
  // Most of the ground has no building around.
  if (textureLod(u_shapes, v_place, ceil(log2(2.0 * wide * size.y))).a == 0.0) {
    light = vec4(1.0, 1.0, ahead, 1.0);
    return;
  }
  vec2 pixel = 1.0 / size;
  vec3 point = pointAt(v_place);
  // The smoother neighbour on each side, so that edges do not bend the surface.
  vec3 left = point - pointAt(v_place - vec2(pixel.x, 0.0)), right = pointAt(v_place + vec2(pixel.x, 0.0)) - point;
  vec3 low = point - pointAt(v_place - vec2(0.0, pixel.y)), high = pointAt(v_place + vec2(0.0, pixel.y)) - point;
  vec3 normal = normalize(cross(dot(left, left) < dot(right, right) ? left : right, dot(low, low) < dot(high, high) ? low : high));
  if (dot(normal, point) > 0.0) normal = -normal;

  float noise = pixelNoise();
  vec2 shape = vec2(length(u_rays[1]) / length(u_rays[0]), 1.0);
  float hidden = 0.0;
  for (int i = 0; i < SIDES; i++) {
    float part = (float(i) + noise) / float(SIDES);
    float angle = float(i) * 2.399963 + noise * 6.2831853;
    vec2 screen = v_place + vec2(cos(angle), sin(angle)) * shape * wide * sqrt(part);
    vec3 way = pointAt(screen) - point;
    float away = length(way);
    hidden += step(0.1, textureLod(u_shapes, screen, 0.0).a) * max(dot(way, normal) / away - 0.08, 0.0) * max(1.0 - away / (2.0 * reach), 0.0);
  }

  float reached = 1.0;
  float length = 3.0 * reach;
  vec3 start = point + normal * 0.0015 * ahead;
  for (int i = 0; i < STEPS && u_sun.z > 0.0; i++) {
    float part = (float(i) + noise + 0.2) / float(STEPS);
    vec3 there = u_toScreen * (start + u_sun * length * part * part);
    vec2 screen = there.xy / there.z * 0.5 + 0.5;
    if (any(lessThan(screen, vec2(0.0))) || any(greaterThan(screen, vec2(1.0)))) break;
    float behind = there.z - aheadAt(screen);
    if (behind > 0.0008 * ahead && behind < reach && textureLod(u_shapes, screen, 0.0).a > 0.1) {
      reached = smoothstep(0.6, 1.0, part);
      break;
    }
  }
  light = vec4(reached, max(1.0 - 3.2 * hidden / float(SIDES), 0.0), ahead, 1.0);
}`;

/** Averages the noise away, without crossing edges. */
const smoothShader = `#version 300 es
precision highp float;
uniform sampler2D u_contact;
out vec4 light;
void main() {
  ivec2 pixel = ivec2(gl_FragCoord.xy);
  ivec2 last = textureSize(u_contact, 0) - 1;
  float ahead = texelFetch(u_contact, pixel, 0).b;
  vec3 sum = vec3(0.0);
  for (int i = 0; i < 16; i++) {
    vec3 near = texelFetch(u_contact, clamp(pixel + ivec2(i % 4, i / 4) - 2, ivec2(0), last), 0).rgb;
    sum += vec3(near.rg, 1.0) * max(1.0 - 40.0 * abs(near.b - ahead) / ahead, 0.001);
  }
  light = vec4(sum.rg / sum.b, ahead, 1.0);
}`;

/** Reads the shares of the sun and of the sky that what is close lets through. */
export const contactLightShader = `
uniform sampler2D u_contact;

vec2 contactAt(vec2 screen, float ahead) {
  vec2 size = vec2(textureSize(u_contact, 0));
  vec2 place = screen * size - 0.5;
  ivec2 corner = ivec2(floor(place));
  vec2 part = fract(place);
  vec3 sum = vec3(0.0);
  for (int i = 0; i < 4; i++) {
    ivec2 step = ivec2(i % 2, i / 2);
    vec3 near = texelFetch(u_contact, clamp(corner + step, ivec2(0), ivec2(size) - 1), 0).rgb;
    vec2 share = mix(1.0 - part, part, vec2(step));
    sum += vec3(near.rg, 1.0) * (share.x * share.y + 0.01) * max(1.0 - 40.0 * abs(near.b - ahead) / ahead, 0.001);
  }
  return sum.rg / sum.b;
}`;

export class Contact {
  private gl: WebGL2RenderingContext;
  private tables: Table[] = [];
  private contact: ProgramInfo;
  private smooth: ProgramInfo;

  constructor(gl: WebGL2RenderingContext) {
    this.gl = gl;
    this.contact = createSquareProgram(gl, contactShader);
    this.smooth = createSquareProgram(gl, smoothShader);
  }

  resize(width: number, height: number) {
    this.free();
    this.tables = [0, 1].map(() => createTable(this.gl, [Math.ceil(width / COARSER), Math.ceil(height / COARSER)]));
  }

  private free = () => this.tables.splice(0).forEach((table) => deleteTable(this.gl, table));

  /** Looks at the depths and at the buildings of a view, and gives what shaders need to read the result. */
  look({ uniforms }: View, depths: WebGLTexture, shapes: WebGLTexture, depthRange: number, sun: number[]) {
    this.gl.bindTexture(this.gl.TEXTURE_2D, shapes);
    this.gl.generateMipmap(this.gl.TEXTURE_2D);
    fillTable(this.gl, this.tables[0], this.contact, { ...uniforms, u_depths: depths, u_shapes: shapes, u_depthRange: depthRange, u_sun: sun });
    fillTable(this.gl, this.tables[1], this.smooth, { u_contact: this.tables[0].texture });
    return this.last();
  }

  last = () => ({ u_contact: this.tables[1].texture });
}
