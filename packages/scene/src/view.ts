import { EARTH_CIRCUMFERENCE, EARTH_RADIUS, worldMetres } from "@rando/engine";
import type { CustomRenderMethodInput, Map as MapLibre } from "maplibre-gl";
import * as twgl from "twgl.js";
import { centreGround, reachOf, worldSize } from "./camera.ts";

/** Places are given as on a flat map, from an origin close to the view, the world being 1 wide. */
export const placeShader = `
const float PI = 3.14159265;
const float EARTH_RADIUS = ${EARTH_RADIUS};
const float EARTH_CIRCUMFERENCE = ${EARTH_CIRCUMFERENCE.toFixed(1)};
/** Latitude of the origin on a flat map, from 0 in the north to 1 in the south. */
uniform float u_origin;

float stretchedLatitude(vec2 place) { return (0.5 - u_origin - place.y) * 2.0 * PI; }

/** Metres on the ground for the width of the world. */
float metresAt(vec2 place) { return EARTH_CIRCUMFERENCE / cosh(stretchedLatitude(place)); }

/** East, south and up at a place, seen from the centre of the Earth. */
mat3 axesAt(vec2 place) {
  float longitude = place.x * 2.0 * PI;
  float latitude = stretchedLatitude(place);
  vec3 east = vec3(cos(longitude), 0.0, -sin(longitude));
  vec3 up = vec3(vec2(sin(longitude), cos(longitude)) / cosh(latitude), tanh(latitude)).xzy;
  return mat3(east, cross(east, up), up);
}`;

/** Finds where places are on the screen, on the globe as on the flat map and in between. */
export const projectShader = `
uniform mat4 u_toFlat;
uniform mat4 u_toRound;
/** From 0 on the flat map to 1 on the globe. */
uniform float u_round;
uniform float u_metres;
/** Distance from the eye to the centre of the view, the world being 1 wide. */
uniform float u_reach;
/** Level that suits the centre of the view. */
uniform float u_level;
uniform vec3 u_eyeFlat;
uniform vec3 u_eyeRound;

/** The map itself blends both projections this way. */
vec4 screenOf(vec2 place, float height) {
  vec4 screen = u_toFlat * vec4(place, height / u_metres, 1.0);
  if (u_round == 0.0) return screen;
  return mix(screen, u_toRound * vec4(axesAt(place)[2] * (1.0 + height / EARTH_RADIUS), 1.0), u_round);
}

/** Way from the eye to a place in metres: east, south and up as they are felt at \`there\`. */
vec3 wayTo(vec2 place, float height, vec2 there) {
  vec3 way = (vec3(place, height / u_metres) - u_eyeFlat) * u_metres;
  if (u_round == 0.0) return way;
  return mix(way, (axesAt(place)[2] * (1.0 + height / EARTH_RADIUS) - u_eyeRound) * axesAt(there) * EARTH_RADIUS, u_round);
}

/** Level of the relief that suits a distance in metres. Its pixels are about two on the screen. */
float levelFrom(float distance) { return max(u_level + log2(distance / u_metres / u_reach), 0.0); }`;

const { m4, v3 } = twgl;
/**
 * What a matrix to the screen tells of the eye: where it is, as every line of sight meets there, and the way back from the screen. All in
 * double precision, as single precision makes the ground shake.
 */
function eyeOf(toScreen: number[]) {
  const back = m4.inverse(toScreen, Array(16)) as number[];
  const at = [8, 9, 10].map((i) => back[i] / back[11]);
  return { at, back };
}
type Eye = ReturnType<typeof eyeOf>;

/** East, south and up at a place, seen from the centre of the Earth. */
function axesAt([x, y]: number[]) {
  const [longitude, latitude] = [x * 2 * Math.PI, Math.atan(Math.sinh((0.5 - y) * 2 * Math.PI))];
  const east = [Math.cos(longitude), 0, -Math.sin(longitude)];
  const up = [Math.sin(longitude) * Math.cos(latitude), Math.sin(latitude), Math.cos(longitude) * Math.cos(latitude)];
  return [east, v3.cross(east, up, Array(3)) as number[], up];
}

/** Directions of the middle of the screen, then what a step to its right and to its top adds. */
function raysFrom({ at, back }: Eye, axes?: number[][]) {
  const [middle, right, top] = [[0, 0, 1], [1, 0, 1], [0, 1, 1]].map((point) => {
    const way = (m4.transformPoint(back, point, Array(3)) as number[]).map((value, i) => value - at[i]);
    return axes ? axes.map((axis) => v3.dot(axis, way)) : way;
  });
  const size = Math.hypot(...middle);
  return [right.map((value, i) => value - middle[i]), top.map((value, i) => value - middle[i]), middle].flat().map((value) => value / size);
}

/** The eye as the air sees it. The map blends its globe and its flat form, but there is only one eye and one sky. */
function eyeOver(origin: number[], flat: Eye, round: Eye, share: number, metres: number) {
  const seen = { place: flat.at.slice(0, 2), height: flat.at[2] * metres, rays: raysFrom(flat) };
  if (!share) return seen;
  const [x, y, z] = round.at;
  const away = Math.hypot(x, y, z);
  const place = [Math.atan2(x, z) / (2 * Math.PI), 0.5 - origin[1] - Math.atanh(y / away) / (2 * Math.PI)];
  const rays = raysFrom(round, axesAt([place[0], place[1] + origin[1]]));
  const blend = (from: number, to: number) => from + (to - from) * share;
  return { place: seen.place.map((value, i) => blend(value, place[i])), height: blend(seen.height, (away - 1) * EARTH_RADIUS), rays: seen.rays.map((value, i) => blend(value, rays[i])) };
}

export type View = ReturnType<typeof viewOf>;

/** Metres above and below the centre of the view between which the ground may be, and by which what stands in a square may leave it. */
const RELIEF = 1500;
const OUTSIDE = 30;

/** Tells whether the view may show some of a square of the world, given by its north west corner and its width. */
export function sightOf({ origin, uniforms: { u_toFlat: matrix, u_metres: metres, u_groundHeight: height } }: View) {
  // Sides of what the screen shows, as planes: a place is inside when the result is positive.
  const sides = [[0, 1], [0, -1], [1, 1], [1, -1]].map(([axis, sign]) => {
    const plane = [0, 4, 8, 12].map((i) => matrix[i + 3] + sign * matrix[i + axis]);
    const length = Math.hypot(...plane.slice(0, 3));
    return plane.map((value) => value / length);
  });
  return (corner: readonly number[], size: number) => {
    const [east, south] = corner.map((place, axis) => place + 0.5 * size - origin[axis]);
    const radius = size * Math.SQRT1_2 + OUTSIDE / metres;
    return !sides.some(([a, b, c, d]) => [-RELIEF, RELIEF].every((rise) => a * east + b * south + (c * (height + rise)) / metres + d < -radius));
  };
}

/** Squares that the view may show up to a distance in metres, by their column and row. */
export function squaresInView(view: View, size: number, far: number) {
  const { origin, uniforms: { u_eyeFlat: eye, u_metres: metres } } = view;
  const inSight = sightOf(view);
  const [column, row] = origin.map((from, axis) => Math.floor((from + eye[axis]) / size));
  const reach = Math.ceil(far / metres / size);
  const squares: number[][] = [];
  for (let i = -reach; i <= reach; i++) {
    for (let j = -reach; j <= reach; j++) {
      const corner = [column + i, row + j];
      const [east, south] = corner.map((place, axis) => (place + 0.5) * size - origin[axis] - eye[axis]);
      const away = Math.max((Math.hypot(east, south) - size * Math.SQRT1_2) * metres - OUTSIDE, 0);
      if (away <= far && inSight(corner.map((place) => place * size), size)) squares.push(corner);
    }
  }
  return squares;
}

export function viewOf(map: MapLibre, { fov, defaultProjectionData: { mainMatrix, fallbackMatrix, projectionTransition } }: CustomRenderMethodInput) {
  const origin = centreGround(map);
  const toFlat = m4.multiply(Array.from(fallbackMatrix), m4.translation([origin[0], origin[1], 0], Array(16)), Array(16)) as number[];
  const flat = eyeOf(toFlat);
  const longitude = (origin[0] - 0.5) * 2 * Math.PI;
  const toRound = m4.multiply(Array.from(mainMatrix), m4.rotationY(longitude, Array(16)), Array(16)) as number[];
  const round = projectionTransition ? eyeOf(toRound) : flat;
  const metres = worldMetres(map.getCenter().lat);
  const eye = eyeOver(origin, flat, round, projectionTransition, metres);
  return {
    origin,
    uniforms: {
      u_toFlat: toFlat, u_toRound: toRound, u_round: projectionTransition,
      u_eyeFlat: flat.at, u_eyeRound: round.at,
      u_rays: eye.rays, u_eyePlace: eye.place, u_eyeHeight: eye.height, u_groundHeight: map.getCenterElevation(),
      u_metres: metres, u_reach: reachOf(map, fov) / worldSize(map.getZoom()),
      u_pixelAngle: 1 / reachOf(map, fov) / map.getPixelRatio(), u_pixelRatio: map.getPixelRatio(),
    },
  };
}
