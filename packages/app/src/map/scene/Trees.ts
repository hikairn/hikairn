import * as twgl from "twgl.js";
import type { Ground } from "./Ground.ts";
import type { Picture } from "./pictures.ts";
import shapes from "./trees.json";
import { CELLS, FAR, treeShader } from "./treeShaders.ts";
import { projectShader, type View } from "./view.ts";
import { worker } from "./worker.ts";

/** Woods are drawn by squares of this many cells, so that only those in view cost anything. */
const PLOT = 32;
/** Distance in metres at which three trees out of four have left. The last ones get wider and take their room. */
const THINNING = 1200;
/** Metres above and below the centre of the view between which the ground may be. */
const RELIEF = 1500;
/** The picture shows each kind from these sides and angles over the horizontal, as set in `tools/trees`. */
const TURNS = 8;
const RISES = [5, 88];
const ROWS = 4;
const CELL_PIXELS = 128;

const float = (value: number) => value.toFixed(3);

const placeShader = `#version 300 es
precision highp float;
precision highp int;
uniform sampler2D u_colours;
uniform highp sampler2D u_depths;
uniform float u_depthRange;
/** Cell of the first tree, counted from the origin, then steps between trees and between rows. The last ones are the closest. */
uniform ivec2 u_first;
uniform ivec2 u_along;
uniform ivec2 u_down;
uniform int u_across;
uniform vec3 u_eye;
out vec2 v_corner;
/** Column and row in the picture, then share of the next column. */
flat out vec3 v_picture;
flat out vec3 v_colour;
flat out vec3 v_right;
flat out vec3 v_top;
flat out vec3 v_towards;
${treeShader}
${projectShader}

/** Light crosses many leaves before it comes out, so a tree is never as pale as the colour of a wood on a drawn map. */
const float PALEST = 0.68;
/** Leaves send back more green than red or blue. What a photo shows beyond that is the ground between the trees. */
const vec2 LEAST_GREEN = vec2(0.86, 0.78);

/** Colour of a wood around a place of the screen. Any closer, a photo shows the light and dark sides of the trees it was taken of. */
vec3 coloursAround(vec4 foot, float metres) {
  vec2 screen = foot.xy / foot.w * 0.5 + 0.5;
  vec2 around = clamp(abs(vec2(20.0, 10.0) / foot.w * vec2(u_toFlat[0][0], u_toFlat[1][1]) / metres), vec2(0.001), vec2(0.04));
  vec3 sum = vec3(0.0);
  float count = 0.0;
  for (int i = 0; i < 12; i++) {
    float turn = float(i) * 2.4;
    vec3 own = textureLod(u_colours, screen + around * sqrt((float(i) + 0.5) / 12.0) * vec2(cos(turn), sin(turn)), 0.0).rgb;
    float share = 0.01 + leafy(own);
    sum += share * own;
    count += share;
  }
  // When a ridge hides the foot of a tree, what the screen shows there is not its ground.
  float shown = textureLod(u_depths, screen, 0.0).r / u_depthRange;
  return mix(sum / count, u_wood, smoothstep(1.002, 1.01, (1.0 - shown) / (0.5 - 0.5 * foot.z / foot.w)));
}

void main() {
  gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  ivec2 cell = u_first + u_along * (gl_InstanceID % u_across) + u_down * (gl_InstanceID / u_across);
  vec2 place = placeIn(cell, random(u_originCell + cell));
  float metres = metresAt(place);
  if (length((place - u_eye.xy) * metres) > ${float(FAR)} || coverIn(place, 0).g < 0.5) return;
  float height = groundHeight(place, 0);
  Tree tree = treeAt(cell, height);
  vec3 path = vec3((u_eye.xy - place) * metres, u_eye.z - height - 0.5 * tree.tall);
  float distance = length(path);
  vec4 foot = screenOf(place, height);
  if (foot.w <= 0.0 || abs(foot.x) > 1.1 * foot.w || foot.y < -1.6 * foot.w || foot.y > 1.1 * foot.w) return;

  // One tree in four stays further away, and takes the room of the others.
  float thinned = smoothstep(0.7, 1.0, distance / ${float(THINNING)});
  bool stays = ((cell + u_originCell) & 1) == ivec2(0);
  float size = 1.0 - (stays ? smoothstep(0.7, 1.0, distance / ${float(FAR)}) : thinned);
  if (size < 0.05) return;

  vec3 own = coloursAround(foot, metres);
  if (leafy(own) < 0.5) return;
  own.rb = min(own.rb, LEAST_GREEN * own.g);
  v_colour = pow(own, vec3(max(log(PALEST) / log(brightnessOf(own)), 1.0)));
  // No two trees have the same green.
  v_colour *= 1.0 + 0.35 * (tree.chance.y - 0.5) + vec3(0.16, 0.05, -0.1) * (tree.chance.x - 0.5);

  // The picture faces the eye.
  v_towards = path / distance;
  vec2 way = normalize(v_towards.xy + vec2(0.0, 0.0001));
  v_right = vec3(way.y, -way.x, 0.0);
  float rise = clamp(v_towards.z, -1.0, 1.0);
  v_top = vec3(-way * rise, sqrt(1.0 - rise * rise));
  v_corner = vec2(gl_VertexID % 2, gl_VertexID / 2);
  float side = tree.tall / TALL[tree.kind] * size;
  vec2 corner = (v_corner - 0.5) * side * vec2(stays ? 1.0 + 0.6 * thinned : 1.0, 1.0);
  vec3 offset = v_right * corner.x + v_top * corner.y;
  gl_Position = screenOf(place + offset.xy / metres, height + 0.48 * tree.tall * size + offset.z);

  // Trees do not all switch to another picture at once.
  float turn = (atan(way.x, -way.y) / (2.0 * PI) + tree.chance.y + 1.0) * ${float(TURNS)};
  float row = (degrees(asin(rise)) - ${float(RISES[0])}) / ${float((RISES[1] - RISES[0]) / (ROWS - 1))} + 0.5 * (tree.chance.x - 0.5);
  v_picture = vec3(floor(turn), float(tree.kind * ${ROWS}) + floor(clamp(row, 0.0, ${float(ROWS - 1)}) + 0.5), fract(turn));
}`;

const leafShader = `#version 300 es
precision highp float;
uniform sampler2D u_trees;
in vec2 v_corner;
flat in vec3 v_picture;
flat in vec3 v_colour;
flat in vec3 v_right;
flat in vec3 v_top;
flat in vec3 v_towards;
layout(location = 0) out vec4 colour;
layout(location = 1) out vec4 shape;

const vec2 SHEET = vec2(${float(TURNS)}, ${float(shapes.length * ROWS)});

void main() {
  vec2 inside = vec2(v_corner.x, 1.0 - v_corner.y);
  vec2 right = dFdx(inside);
  vec2 down = dFdy(inside);
  vec4 first = textureGrad(u_trees, (vec2(mod(v_picture.x, SHEET.x), v_picture.y) + inside) / SHEET, right / SHEET, down / SHEET);
  vec4 second = textureGrad(u_trees, (vec2(mod(v_picture.x + 1.0, SHEET.x), v_picture.y) + inside) / SHEET, right / SHEET, down / SHEET);
  vec4 tree = mix(first, second, smoothstep(0.35, 0.65, v_picture.z));
  // Smaller versions of the picture blur the leaves with the gaps between them.
  float smaller = max(log2(length(right) * ${float(CELL_PIXELS)}), 0.0);
  float amount = smoothstep(0.25, 0.6, tree.a * (1.0 + 0.25 * smaller));
  if (amount < 0.1) discard;
  vec2 tilt = tree.rg * 2.0 - 1.0;
  vec3 normal = v_right * tilt.x + v_top * tilt.y + v_towards * sqrt(max(1.0 - dot(tilt, tilt), 0.0));
  // The colour of a wood is the average of its trees, kept at 100 out of 255 in the picture.
  colour = vec4(min(v_colour * pow(tree.b * 2.55, 0.4545), 1.0), amount);
  shape = vec4(normal * 0.5 + 0.5, amount);
}`;

/** Woods in relief close to the eye. They are drawn on the map before it is lit, and get the same light as the ground. */
export class Trees {
  private gl: WebGL2RenderingContext;
  private ground: Ground;
  private program: twgl.ProgramInfo;
  private vertices: WebGLVertexArrayObject;
  private picture: WebGLTexture | null = null;
  private wanted = false;

  constructor(gl: WebGL2RenderingContext, ground: Ground) {
    this.gl = gl;
    this.ground = ground;
    this.program = twgl.createProgramInfo(gl as unknown as WebGLRenderingContext, [placeShader, leafShader]);
    this.vertices = gl.createVertexArray();
  }

  /** Asks for the picture the first time that a tree could be seen, then calls back. */
  private async load(ready: () => void) {
    if (this.wanted) return;
    this.wanted = true;
    const { width, height, data } = await worker.picture(new URL("./trees.webp", import.meta.url).href);
    const { gl } = this;
    this.picture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.picture);
    for (const setting of [gl.UNPACK_FLIP_Y_WEBGL, gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL]) gl.pixelStorei(setting, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(data.buffer));
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    // Any smaller, and trees would mix with their neighbours in the picture.
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAX_LOD, 4);
    gl.bindTexture(gl.TEXTURE_2D, null);
    ready();
  }

  /** Whether there is any to draw. */
  visible({ uniforms: { u_reach, u_metres, u_round } }: View, ready: () => void) {
    const close = u_round === 0 && u_reach * u_metres < FAR;
    if (close) this.load(ready).catch(() => (this.wanted = false));
    return close && !!this.picture;
  }

  /** Draws over a picture, from a copy of its colours and depths. */
  draw({ origin, uniforms }: View, { colours, depths }: Picture, depthRange: number) {
    const { gl } = this;
    const [x, y, z] = uniforms.u_eyeFlat;
    const ground = this.ground.uniforms(origin);
    gl.useProgram(this.program.program);
    gl.bindVertexArray(this.vertices);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.depthMask(true);
    gl.disable(gl.CULL_FACE);
    gl.enable(gl.BLEND);
    gl.blendEquation(gl.FUNC_ADD);
    gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    twgl.setUniforms(this.program, {
      ...ground, ...uniforms, u_colours: colours, u_depths: depths, u_depthRange: depthRange, u_trees: this.picture, u_eye: [x, y, z * uniforms.u_metres],
    });
    // From the furthest to the closest, so that the edges of leaves blend with what is behind.
    for (const { first, away, middle } of this.plots(origin, uniforms)) {
      const step = away > THINNING ? 2 : 1;
      const across = PLOT / step;
      const towards = middle.map((place) => (place < 0 ? step : -step));
      const start = first.map((from, axis) => (towards[axis] > 0 ? from : from + PLOT - step));
      const [column, row] = [[towards[0], 0], [0, towards[1]]];
      const sideways = Math.abs(middle[0]) > Math.abs(middle[1]);
      twgl.setUniforms(this.program, { u_first: start, u_along: sideways ? row : column, u_down: sideways ? column : row, u_across: across });
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, across * across);
    }
    gl.disable(gl.BLEND);
    gl.bindVertexArray(null);
  }

  /** Squares of cells that the view may show, the furthest first. Their middle is counted from the eye. */
  private plots(origin: readonly number[], { u_toFlat: matrix, u_eyeFlat: [x, y], u_metres: metres, u_groundHeight: height }: View["uniforms"]) {
    // Sides of what the screen shows, as planes: a place is inside when the result is positive.
    const sides = [[0, 1], [0, -1], [1, 1], [1, -1]].map(([axis, sign]) => {
      const plane = [0, 4, 8, 12].map((i) => matrix[i + 3] + sign * matrix[i + axis]);
      const size = Math.hypot(...plane.slice(0, 3));
      return plane.map((value) => value / size);
    });
    const size = PLOT / CELLS;
    const radius = (size * Math.SQRT1_2 + 30 / metres);
    const [column, row] = [x, y].map((place, axis) => Math.floor((origin[axis] + place) / size));
    const reach = Math.ceil(FAR / metres / size);
    const plots: { first: number[]; middle: number[]; away: number }[] = [];
    for (let i = -reach; i <= reach; i++) {
      for (let j = -reach; j <= reach; j++) {
        const corner = [column + i, row + j];
        const [east, south] = corner.map((place, axis) => (place + 0.5) * size - origin[axis]);
        const middle = [east - x, south - y];
        const away = Math.max(Math.hypot(...middle) - radius, 0) * metres;
        const hidden = away > FAR || sides.some(([a, b, c, d]) => [-RELIEF, RELIEF].every((rise) => a * east + b * south + (c * (height + rise)) / metres + d < -radius));
        if (!hidden) plots.push({ first: corner.map((place, axis) => place * PLOT - Math.floor(origin[axis] * CELLS)), middle, away });
      }
    }
    return plots.sort((a, b) => b.away - a.away);
  }

  delete() {
    this.gl.deleteTexture(this.picture);
    this.gl.deleteVertexArray(this.vertices);
    this.gl.deleteProgram(this.program.program);
  }
}
