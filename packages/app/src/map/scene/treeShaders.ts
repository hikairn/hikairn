import { coverShader, groundShader } from "./groundShaders.ts";
import { randomShader } from "./random.ts";
import shapes from "./trees.json";
import { projectShader } from "./view.ts";

/** Beyond this distance in metres, trees are a few pixels high and the map itself is enough. */
export const FAR = 4000;
/** Trees stand in the cells of a grid fixed to the world, one in each cell of a wood. */
export const CELLS = 2 ** 22;

const float = (value: number) => value.toFixed(3);
const list = (values: number[]) => `float[](${values.map(float).join(", ")})`;

/** Says where every tree is and how it looks, for those who draw it and for those who need its shadow. */
export const treeShader = `
${groundShader}
${coverShader}
${randomShader}
/** Cell that holds the origin, and where the origin is in it. */
uniform ivec2 u_originCell;
uniform vec2 u_inCell;
/** Height and width of each kind of tree in its square picture. */
const float TALL[${shapes.length}] = ${list(shapes.map(({ tall }) => tall))};
const float WIDE[${shapes.length}] = ${list(shapes.map(({ wide }) => wide))};
/** Average height of the top of a wood, in metres. */
const float CANOPY = 15.0;

/** Usual colour of woods. */
uniform vec3 u_wood;

float brightnessOf(vec3 colour) { return dot(colour, vec3(0.3, 0.59, 0.11)); }

/** Whether a colour of the map is one of a wood. Clearings, tracks and rocks inside a wood have no tree. */
float leafy(vec3 colour) {
  float palest = min(2.0 * brightnessOf(u_wood), 0.9);
  return smoothstep(0.95, 1.0, colour.g / max(colour.r, 0.01)) * (1.0 - smoothstep(0.9 * palest, 1.05 * palest, brightnessOf(colour)));
}

struct Tree {
  vec2 place;
  /** Height in metres. */
  float tall;
  /** The first two are conifers. */
  int kind;
  vec4 chance;
};

vec4 random(ivec2 cell) {
  return vec4((uvec4(mixedFrom(cell)) * uvec4(1u, 48271u, 69621u, 39373u)) >> 16) / 65536.0;
}

vec2 placeIn(ivec2 cell, vec4 chance) { return (vec2(cell) + 0.15 + 0.7 * chance.xy - u_inCell) / ${CELLS.toFixed(1)}; }

/** The tree of a cell counted from the origin, for some height of the ground. */
Tree treeAt(ivec2 cell, float height) {
  vec4 chance = random(u_originCell + cell);
  vec2 place = placeIn(cell, chance);
  // Conifers higher up, round trees below, and both in between. The limit comes down away from the tropics.
  float conifers = (height - 2100.0 + 28.0 * abs(degrees(atan(sinh(stretchedLatitude(place)))))) / 700.0 + chance.z;
  float other = fract(chance.z * 16.0);
  int kind = conifers > 0.5 ? (other < 0.7 ? 0 : 1) : (other < 0.5 ? 2 : 3);
  return Tree(place, (kind < 2 ? 23.0 : 17.0) * (0.55 + 0.75 * chance.w * chance.w), kind, chance);
}

/** Height of the trees over the ground at a place. When their crowns are finer than the level, only the top of the wood is known. */
float treesOver(vec2 place, float height, int level) {
  float wood = smoothstep(0.3, 0.7, coverIn(place, level).g);
  if (wood == 0.0) return 0.0;
  float metres = metresAt(place);
  if (pixelMetres(place, level) > 0.6 * metres / ${CELLS.toFixed(1)}) return wood * CANOPY;
  Tree tree = treeAt(ivec2(floor(place * ${CELLS.toFixed(1)} + u_inCell)), height);
  float radius = 0.45 * tree.tall * WIDE[tree.kind] / TALL[tree.kind];
  float away = length(place - tree.place) * metres / radius;
  if (away > 1.0) return 0.0;
  return wood * tree.tall * (tree.kind < 2 ? 1.0 - away : 0.45 + 0.55 * sqrt(1.0 - away * away));
}`;

/** Where the grid is, computed in double precision. */
export const treeUniforms = (origin: readonly number[]) => ({
  u_originCell: origin.map((place) => Math.floor(place * CELLS)),
  u_inCell: origin.map((place) => place * CELLS - Math.floor(place * CELLS)),
});

/** Distance in metres at which three trees out of four have left. The last ones get wider and take their room. */
export const THINNING = 1200;
/** The picture shows each kind from these sides and angles over the horizontal, as set in `tools/trees`. */
const TURNS = 8;
const RISES = [5, 88];
const ROWS = 4;
const CELL_PIXELS = 128;


/** Stands a square picture at the place of each tree. */
export const treeVertexShader = `#version 300 es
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

export const treeFragmentShader = `#version 300 es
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
