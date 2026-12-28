import { coverShader, groundShader } from "./groundShaders.ts";
import shapes from "./trees.json";

/** Beyond this distance in metres, trees are a few pixels high and the map itself is enough. */
export const FAR = 4000;
/** Trees stand in the cells of a grid fixed to the world, one in each cell of a wood. */
export const CELLS = 2 ** 22;

const list = (values: number[]) => `float[](${values.map((value) => value.toFixed(3)).join(", ")})`;

/** Says where every tree is and how it looks, for those who draw it and for those who need its shadow. */
export const treeShader = `
${groundShader}
${coverShader}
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
  uvec2 seed = uvec2(cell) * uvec2(1597334677u, 3812015801u);
  uint mixed = (seed.x ^ seed.y) * 1597334677u;
  return vec4((uvec4(mixed) * uvec4(1u, 48271u, 69621u, 39373u)) >> 16) / 65536.0;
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
