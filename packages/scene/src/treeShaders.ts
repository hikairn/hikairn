import { coverShader, groundShader } from "./groundShaders.ts";
import { randomShader } from "./random.ts";
import shapes from "./trees.json";
import { projectShader, viewShader } from "./view.ts";

/** Distance in metres up to which trees are drawn one by one. Further, `canopy.ts` finds them for each pixel. */
export const FAR = 2800;
/** Trees stand in the cells of a grid fixed to the world, one in each cell where some are known, as high as measured. */
export const CELLS = 2 ** 22;

const float = (value: number) => value.toFixed(3);
const list = (values: number[]) => `float[](${values.map(float).join(", ")})`;

/** Says where every tree is and how it looks, for those who draw it and for those who need its shadow. */
export const treePlaceShader = `
/** Cells across the world. */
const float CELLS = ${CELLS.toFixed(1)};
/** Cell that holds the origin, and where the origin is in it. */
uniform ivec2 u_originCell;
uniform vec2 u_inCell;
/** Height and width of each kind of tree in its square picture. */
const float TALL[${shapes.length}] = ${list(shapes.map(({ tall }) => tall))};
const float WIDE[${shapes.length}] = ${list(shapes.map(({ wide }) => wide))};

/** Usual colour of woods. */
uniform vec3 u_wood;

float brightnessOf(vec3 colour) { return dot(colour, vec3(0.3, 0.59, 0.11)); }

/** Whether a colour of the map may be one of leaves, and not of the ground beside them. */
float leafy(vec3 colour) {
  float palest = min(2.0 * brightnessOf(u_wood), 0.9);
  return smoothstep(0.95, 1.0, colour.g / max(colour.r, 0.01)) * (1.0 - smoothstep(0.9 * palest, 1.05 * palest, brightnessOf(colour)));
}

/** Any lower, in metres, it is only a bush or an error. */
const float LEAST = 2.0;

struct Tree {
  vec2 place;
  /** Height in metres. */
  float tall;
  /** Width of its crown for this height, 1 being usual. */
  float wide;
  /** The first two are conifers. */
  int kind;
  vec4 chance;
};

/** Half of the width of its crown, in metres. */
float crownOf(Tree tree) { return 0.45 * tree.tall * tree.wide * WIDE[tree.kind] / TALL[tree.kind]; }

vec4 random(ivec2 cell) {
  return vec4((uvec4(mixedFrom(cell)) * uvec4(1u, 48271u, 69621u, 39373u)) >> 16) / 65536.0;
}

vec2 placeIn(ivec2 cell, vec4 chance) { return (vec2(cell) + 0.15 + 0.7 * chance.xy - u_inCell) / CELLS; }

/** Levels that say where trees stand, with pixels of at most four cells. The coarser ones only know that there is a wood. */
int treeLevels() { return clamp(int(round(log2(4.0 * u_pixels / CELLS))), 0, LEVELS); }

/** Height of the tree of a cell counted from the origin, in metres. */
float tallIn(ivec2 cell) {
  vec3 cover;
  findCover((vec2(cell) + 0.5 - u_inCell) / CELLS, 0, treeLevels(), cover);
  return cover.g;
}

/** What the trees around a place have in common. */
struct Wood {
  /** Side of a cell, in metres. */
  float room;
  /** Share of conifers, from -0.5 for none to 0.5 for all. */
  float conifers;
};

/** Conifers higher up, round trees below, and both in between. The limit comes down away from the tropics. */
Wood woodAt(vec2 place, float height) {
  return Wood(metresAt(place) / CELLS, (height - 2100.0 + 28.0 * abs(degrees(atan(sinh(stretchedLatitude(place)))))) / 700.0);
}

/** The tree of a cell counted from the origin. */
Tree treeAt(ivec2 cell, Wood wood) {
  vec4 chance = random(u_originCell + cell);
  float other = fract(chance.z * 16.0);
  int kind = wood.conifers + chance.z > 0.5 ? (other < 0.7 ? 0 : 1) : (other < 0.5 ? 2 : 3);
  Tree tree = Tree(placeIn(cell, chance), tallIn(cell) * (0.9 + 0.2 * chance.w), 0.8 + 0.45 * fract(chance.w * 16.0), kind, chance);
  // Small trees grow closer together than the cells, so one stands for a few.
  const float ROOM = 0.42;
  tree.wide *= clamp(ROOM * wood.room / crownOf(tree), 1.0, 1.7);
  return tree;
}

/** Colour of leaves from that of a wood on the map. */
vec3 leavesOf(vec3 own) {
  // Light crosses many leaves before it comes out, so a tree is never as pale as the colour of a wood on a drawn map.
  const float PALEST = 0.52;
  // Leaves send back more green than red or blue. What a photo shows beyond that is the ground between the trees.
  const vec2 LEAST_GREEN = vec2(0.86, 0.78);
  own.rb = min(own.rb, LEAST_GREEN * own.g);
  return own * min(PALEST / brightnessOf(own), 1.0);
}

/** Height of its leaves at some part of that width from its trunk. */
float crownHeight(Tree tree, float away) {
  if (away > 1.0) return 0.0;
  return tree.tall * (tree.kind < 2 ? 1.0 - away : 0.45 + 0.55 * sqrt(1.0 - away * away));
}

/** No two trees have the same green. */
vec3 treeTint(Tree tree) { return 1.0 + 0.35 * (tree.chance.y - 0.5) + vec3(0.1, 0.03, -0.06) * (tree.chance.x - 0.5); }

/** Height of the trees over the ground at a place. When their crowns are finer than the level, only the top of the wood is known. */
float treesOver(vec2 place, float height, int level) {
  float metres = metresAt(place);
  if (pixelMetres(place, level) > 0.6 * metres / CELLS) return coverIn(place, level).g;
  Tree tree = treeAt(ivec2(floor(place * CELLS + u_inCell)), woodAt(place, height));
  return tree.tall < LEAST ? 0.0 : crownHeight(tree, length(place - tree.place) * metres / crownOf(tree));
}`;

export const treeShader = `
${groundShader}
${coverShader}
${randomShader}
${treePlaceShader}`;

/** Share of the trees that is drawn at a distance in metres. `canopy.ts` takes the place of the others. */
export const shownShader = `
float shownAt(float distance) { return 1.0 - smoothstep(0.4, 1.0, distance / ${float(FAR)}); }`;

/** Where the grid is, computed in double precision. */
export const treeUniforms = (origin: readonly number[]) => ({
  u_originCell: origin.map((place) => Math.floor(place * CELLS)),
  u_inCell: origin.map((place) => place * CELLS - Math.floor(place * CELLS)),
});

/** Puts the ground in the shade of the crowns that will stand over it. */
export const treeShadeShader = `#version 300 es
precision highp float;
precision highp int;
in vec2 v_place;
uniform sampler2D u_colours;
uniform highp sampler2D u_depths;
uniform float u_depthRange;
layout(location = 0) out vec4 colour;
layout(location = 1) out vec4 shape;
${treeShader}
${viewShader}
${shownShader}

/** Share of the light that trees take. */
const float TAKEN = 0.72;

void main() {
  colour = textureLod(u_colours, v_place, 0.0);
  shape = vec4(0.0);
  float depth = textureLod(u_depths, v_place, 0.0).r;
  if (depth >= 1.0) return;
  Seen seen = lookAt(vec3(v_place, min(depth / u_depthRange, 1.0)) * 2.0 - 1.0);
  float distance = length(seen.path);
  Tree tree = treeAt(ivec2(floor(seen.place * CELLS + u_inCell)), woodAt(seen.place, seen.height));
  if (tree.tall < LEAST) return;
  float under = 1.0 - smoothstep(0.6, 1.4, length(seen.place - tree.place) * metresAt(seen.place) / crownOf(tree));
  under *= shownAt(distance);
  // A photo shows the tops and the shade of trees there, which now stand above that ground.
  colour.rgb = mix(colour.rgb, u_wood, 0.8 * under) * pow(1.0 - TAKEN * under, 1.0 / 2.2);
}`;

/** Distance in metres at which three trees out of four have left. The last ones get wider and take their room. */
export const THINNING = 1200;
/** The picture shows each kind from these sides and angles over the horizontal, as set in `tools/trees`. */
const TURNS = 8;
const RISES = [5, 88];
const ROWS = 4;
const CELL_PIXELS = 192;

/** Stands a square picture at the place of each tree. */
export const treeVertexShader = `#version 300 es
precision highp float;
precision highp int;
uniform sampler2D u_colours;
uniform highp sampler2D u_depths;
uniform float u_depthRange;
/** First cell of its square, counted from the origin, then cells between two trees, and trees in a row. */
layout(location = 0) in ivec2 a_first;
uniform int u_step;
uniform int u_across;
uniform vec3 u_eye;
out vec2 v_corner;
/** Column and row in the picture, then share of the next column. */
flat out vec3 v_picture;
flat out vec3 v_colour;
flat out vec3 v_right;
flat out vec3 v_top;
flat out vec3 v_towards;
/** Depth on the screen of the middle of the tree, and how much closer the front of its crown is. */
out vec2 v_depth;
${treeShader}
${projectShader}
${shownShader}

/** Colour of a wood around a place of the screen. Any closer, a photo shows the light and dark sides of the trees it was taken of. */
vec3 coloursAround(vec4 foot, float metres) {
  vec2 screen = foot.xy / foot.w * 0.5 + 0.5;
  vec2 around = clamp(abs(vec2(20.0, 10.0) / foot.w * vec2(u_toFlat[0][0], u_toFlat[1][1]) / metres), vec2(0.001), vec2(0.04));
  vec3 sum = vec3(0.0);
  float count = 0.0;
  for (int i = 0; i < 12; i++) {
    float turn = float(i) * 2.4;
    vec3 own = textureLod(u_colours, screen + around * sqrt((float(i) + 0.5) / 12.0) * vec2(cos(turn), sin(turn)), 0.0).rgb;
    // What is dark there was in the shade, and says little of the colour of leaves.
    float share = (0.01 + leafy(own)) * (0.05 + brightnessOf(own));
    sum += share * own;
    count += share;
  }
  // When a ridge hides the foot of a tree, what the screen shows there is not its ground.
  float shown = textureLod(u_depths, screen, 0.0).r / u_depthRange;
  vec3 leaves = mix(u_wood, sum / count, smoothstep(0.0, 0.5, count));
  return mix(leaves, u_wood, smoothstep(1.002, 1.01, (1.0 - shown) / (0.5 - 0.5 * foot.z / foot.w)));
}

void main() {
  gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  int inSquare = gl_InstanceID % (u_across * u_across);
  ivec2 cell = a_first + u_step * ivec2(inSquare % u_across, inSquare / u_across);
  if (u_step == 1 && tallIn(cell) < LEAST) return;
  // Further away, only the highest tree of each square of four stays.
  ivec2 corner = ((u_originCell + cell) & ~1) - u_originCell;
  ivec2 staying = corner;
  float highest = 0.0;
  float beside = -1.0;
  for (int i = 0; i < 4; i++) {
    ivec2 other = corner + ivec2(i % 2, i / 2);
    float tall = tallIn(other);
    if (tall < LEAST) continue;
    beside++;
    // Trees of the same height would otherwise stand in lines.
    tall += random(u_originCell + other).w;
    if (tall > highest) { highest = tall; staying = other; }
  }
  if (highest == 0.0) return;
  if (u_step > 1) cell = staying;
  vec2 place = placeIn(cell, random(u_originCell + cell));
  float metres = metresAt(place);
  if (length((place - u_eye.xy) * metres) > ${float(FAR)}) return;
  float height = groundHeight(place, 0);
  Tree tree = treeAt(cell, woodAt(place, height));
  vec3 path = vec3((u_eye.xy - place) * metres, u_eye.z - height - 0.5 * tree.tall);
  float distance = length(path);
  vec4 foot = screenOf(place, height);
  if (foot.w <= 0.0 || abs(foot.x) > 1.1 * foot.w || foot.y < -1.6 * foot.w || foot.y > 1.1 * foot.w) return;

  // Those that stay take the room of the others.
  float thinned = smoothstep(0.7, 1.0, distance / ${float(THINNING)});
  bool stays = cell == staying;
  float size = stays ? 1.0 : 1.0 - thinned;
  // Each shrinks into the wood at its own distance. Seen through, it would only be the ghost of a tree.
  size *= smoothstep(0.0, 0.2, 1.2 * shownAt(distance) - fract(tree.chance.x * 16.0));
  if (size < 0.05) return;

  vec3 own = coloursAround(foot, metres);
  v_colour = leavesOf(own) * treeTint(tree);

  // The picture faces the eye.
  v_towards = path / distance;
  vec2 way = normalize(v_towards.xy + vec2(0.0, 0.0001));
  // One in two is seen in a mirror.
  v_right = vec3(way.y, -way.x, 0.0) * (fract(tree.chance.y * 16.0) < 0.5 ? 1.0 : -1.0);
  float rise = clamp(v_towards.z, -1.0, 1.0);
  v_top = vec3(-way * rise, sqrt(1.0 - rise * rise));
  v_corner = vec2(gl_VertexID % 2, gl_VertexID / 2);
  float side = tree.tall / TALL[tree.kind] * size;
  vec2 aside = (v_corner - 0.5) * side * vec2(tree.wide * (stays ? 1.0 + 0.2 * beside * thinned : 1.0), 1.0);
  vec3 offset = v_right * aside.x + v_top * aside.y;
  gl_Position = screenOf(place + offset.xy / metres, height + 0.48 * tree.tall * size + offset.z);

  // The picture is flat, but the crown is as deep as it is wide.
  vec3 front = v_towards * 0.5 * side * WIDE[tree.kind];
  vec4 closer = screenOf(place + (offset + front).xy / metres, height + 0.48 * tree.tall * size + offset.z + front.z);
  v_depth = vec2(gl_Position.z / gl_Position.w, closer.w > 0.0 ? closer.z / closer.w : gl_Position.z / gl_Position.w) * 0.5 + 0.5;
  v_depth.y -= v_depth.x;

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
in vec2 v_depth;
uniform float u_depthRange;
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
  if (tree.a * (1.0 + 0.25 * smaller) < 0.42) discard;
  vec2 tilt = tree.rg * 2.0 - 1.0;
  float front = sqrt(max(1.0 - dot(tilt, tilt), 0.0));
  vec3 normal = v_right * tilt.x + v_top * tilt.y + v_towards * front;
  gl_FragDepth = (v_depth.x + v_depth.y * front) * u_depthRange;
  // The colour of a wood is the average of its trees, kept at 100 out of 255 in the picture.
  // The sun leaves the inside of a crown darker than an even sky does.
  colour = vec4(min(v_colour * pow(tree.b * 2.55, 0.65), 1.0), 1.0);
  shape = vec4(normal * 0.5 + 0.5, 1.0);
}`;
