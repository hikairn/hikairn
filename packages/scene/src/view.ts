import { EARTH_CIRCUMFERENCE, EARTH_RADIUS } from "@rando/engine";
import type { CustomRenderMethodInput, Map as MapLibre } from "maplibre-gl";
import * as twgl from "twgl.js";
import { centreGround, reachOf, worldMetres, worldSize } from "./camera.ts";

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
struct Projection {
  mat4 toFlat;
  mat4 toRound;
  /** From 0 on the flat map to 1 on the globe. */
  float round;
  float metres;
  float origin;
};
uniform mat4 u_toFlat;
uniform mat4 u_toRound;
uniform float u_round;
uniform float u_metres;
/** Distance from the eye to the centre of the view, the world being 1 wide. */
uniform float u_reach;
/** Level that suits the centre of the view. */
uniform float u_level;

/** The map itself blends both projections this way. */
vec4 screenOf(vec2 place, float height, Projection projection) {
  vec4 screen = projection.toFlat * vec4(place, height / projection.metres, 1.0);
  if (projection.round == 0.0) return screen;
  float longitude = place.x * 2.0 * PI;
  float latitude = (0.5 - projection.origin - place.y) * 2.0 * PI;
  vec3 point = vec3(vec2(sin(longitude), cos(longitude)) / cosh(latitude), tanh(latitude)).xzy;
  return mix(screen, projection.toRound * vec4(point * (1.0 + height / EARTH_RADIUS), 1.0), projection.round);
}

/** Level of the relief that suits a distance in metres. Its pixels are about two on the screen. */
float levelFrom(float distance) { return max(u_level + log2(distance / u_metres / u_reach), 0.0); }

vec4 screenOf(vec2 place, float height) { return screenOf(place, height, Projection(u_toFlat, u_toRound, u_round, u_metres, u_origin)); }`;

/** Finds what each pixel of the screen shows. */
export const viewShader = `
${projectShader}
/** From the screen to the way from the eye, as single precision is too coarse for places seen from the centre of the Earth. */
uniform mat4 u_fromFlat;
uniform mat4 u_fromRound;
uniform vec3 u_eyeFlat;
uniform vec3 u_eyeRound;
/** Height of the eye over the globe, in metres. */
uniform float u_roundHeight;
/** Angle of a pixel of the screen. */
uniform float u_pixelAngle;

struct Seen {
  vec2 place;
  float height;
  /** Way from the eye in metres: east, south and up as felt at the place. */
  vec3 path;
};

vec2 placeOnGlobe(vec3 point) {
  return vec2(atan(point.x, point.z) / (2.0 * PI), 0.5 - u_origin - atanh(point.y / length(point)) / (2.0 * PI));
}

Seen lookAt(vec3 screen) {
  vec4 point = u_fromFlat * vec4(screen, 1.0);
  vec3 way = point.xyz / point.w;
  Seen seen = Seen(u_eyeFlat.xy + way.xy, (u_eyeFlat.z + way.z) * u_metres, way * u_metres);
  if (u_round == 0.0) return seen;
  point = u_fromRound * vec4(screen, 1.0);
  way = point.xyz / point.w;
  vec2 place = placeOnGlobe(u_eyeRound + way);
  // How much further from the centre of the Earth than the eye, without taking a large number from another.
  float eye = 1.0 + u_roundHeight / EARTH_RADIUS;
  float more = 2.0 * dot(way, u_eyeRound) + dot(way, way);
  float height = u_roundHeight + more / (sqrt(eye * eye + more) + eye) * EARTH_RADIUS;
  return Seen(mix(seen.place, place, u_round), mix(seen.height, height, u_round), mix(seen.path, way * axesAt(place) * EARTH_RADIUS, u_round));
}`;

const { m4, v3 } = twgl;
/** Inverts in double precision, as single precision makes the ground shake. */
const invert = (matrix: number[]) => m4.inverse(matrix, Array(16)) as number[];
/** The camera is where every line of sight meets. */
const eyeOf = (inverse: number[]) => [8, 9, 10].map((i) => inverse[i] / inverse[11]);
/** From the screen to the way from the eye. */
const fromEye = (inverse: number[]) => m4.multiply(m4.translation(eyeOf(inverse).map((value) => -value), Array(16)), inverse, Array(16)) as number[];

/** East, south and up at a place, seen from the centre of the Earth. */
function axesAt([x, y]: number[]) {
  const [longitude, latitude] = [x * 2 * Math.PI, Math.atan(Math.sinh((0.5 - y) * 2 * Math.PI))];
  const east = [Math.cos(longitude), 0, -Math.sin(longitude)];
  const up = [Math.sin(longitude) * Math.cos(latitude), Math.sin(latitude), Math.cos(longitude) * Math.cos(latitude)];
  return [east, v3.cross(east, up, Array(3)) as number[], up];
}

/** Directions of the middle of the screen, then what a step to its right and to its top adds. */
function raysFrom(inverse: number[], eye: number[], axes?: number[][]) {
  const [middle, right, top] = [[0, 0, 1], [1, 0, 1], [0, 1, 1]].map((point) => {
    const way = (m4.transformPoint(inverse, point, Array(3)) as number[]).map((value, i) => value - eye[i]);
    return axes ? axes.map((axis) => v3.dot(axis, way)) : way;
  });
  const size = Math.hypot(...middle);
  return [right.map((value, i) => value - middle[i]), top.map((value, i) => value - middle[i]), middle].flat().map((value) => value / size);
}

/** The eye as the air sees it. The map blends its globe and its flat form, but there is only one eye and one sky. */
function eyeOver(origin: number[], fromFlat: number[], fromRound: number[], round: number, metres: number) {
  const flat = eyeOf(fromFlat);
  const seen = { place: flat.slice(0, 2), height: flat[2] * metres, rays: raysFrom(fromFlat, flat) };
  if (!round) return seen;
  const eye = eyeOf(fromRound);
  const away = Math.hypot(...eye);
  const place = [Math.atan2(eye[0], eye[2]) / (2 * Math.PI), 0.5 - origin[1] - Math.atanh(eye[1] / away) / (2 * Math.PI)];
  const rays = raysFrom(fromRound, eye, axesAt([place[0], place[1] + origin[1]]));
  const blend = (from: number, to: number) => from + (to - from) * round;
  return { place: seen.place.map((value, i) => blend(value, place[i])), height: blend(seen.height, (away - 1) * EARTH_RADIUS), rays: seen.rays.map((value, i) => blend(value, rays[i])) };
}

/** Inverse of three axes, given one after the other. */
function inverse3(axes: number[]) {
  const [a, b, c] = [0, 3, 6].map((i) => axes.slice(i, i + 3));
  const across = [v3.cross(b, c, Array(3)), v3.cross(c, a, Array(3)), v3.cross(a, b, Array(3))] as number[][];
  const size = v3.dot(a, across[0]);
  return [0, 1, 2].flatMap((i) => across.map((axis) => axis[i] / size));
}

export type View = ReturnType<typeof viewOf>;

/** Metres above and below the centre of the view between which the ground may be, and by which what stands in a square may leave it. */
const RELIEF = 1500;
const OUTSIDE = 30;

/** Squares of the world that the view may show up to a distance in metres, by their column and row, with how far they are. */
export function squaresInView({ origin, uniforms: { u_toFlat: matrix, u_eyeFlat: [x, y], u_metres: metres, u_groundHeight: height } }: View, size: number, far: number) {
  // Sides of what the screen shows, as planes: a place is inside when the result is positive.
  const sides = [[0, 1], [0, -1], [1, 1], [1, -1]].map(([axis, sign]) => {
    const plane = [0, 4, 8, 12].map((i) => matrix[i + 3] + sign * matrix[i + axis]);
    const length = Math.hypot(...plane.slice(0, 3));
    return plane.map((value) => value / length);
  });
  const radius = size * Math.SQRT1_2 + OUTSIDE / metres;
  const [column, row] = [x, y].map((place, axis) => Math.floor((origin[axis] + place) / size));
  const reach = Math.ceil(far / metres / size);
  const squares: { corner: number[]; away: number }[] = [];
  for (let i = -reach; i <= reach; i++) {
    for (let j = -reach; j <= reach; j++) {
      const corner = [column + i, row + j];
      const [east, south] = corner.map((place, axis) => (place + 0.5) * size - origin[axis]);
      const away = Math.max(Math.hypot(east - x, south - y) - radius, 0) * metres;
      const hidden = away > far || sides.some(([a, b, c, d]) => [-RELIEF, RELIEF].every((rise) => a * east + b * south + (c * (height + rise)) / metres + d < -radius));
      if (!hidden) squares.push({ corner, away });
    }
  }
  return squares;
}

export function viewOf(map: MapLibre, { fov, defaultProjectionData: { mainMatrix, fallbackMatrix, projectionTransition } }: CustomRenderMethodInput) {
  const origin = centreGround(map);
  const toFlat = m4.multiply(Array.from(fallbackMatrix), m4.translation([origin[0], origin[1], 0], Array(16)), Array(16)) as number[];
  const fromFlat = invert(toFlat);
  const longitude = (origin[0] - 0.5) * 2 * Math.PI;
  const toRound = m4.multiply(Array.from(mainMatrix), m4.rotationY(longitude, Array(16)), Array(16)) as number[];
  const fromRound = projectionTransition ? invert(toRound) : fromFlat;
  const metres = worldMetres(map.getCenter().lat);
  const eye = eyeOver(origin, fromFlat, fromRound, projectionTransition, metres);
  // Metres ahead of the eye for one unit of depth in the matrix.
  const flatEye = eyeOf(fromFlat);
  const middle = m4.transformPoint(fromFlat, [0, 0, 0], Array(3)) as number[];
  const unit = Math.hypot(...middle.map((value, i) => value - flatEye[i])) * fromFlat[15] * metres;
  return {
    origin,
    uniforms: {
      u_toFlat: toFlat, u_toRound: toRound, u_fromFlat: fromEye(fromFlat), u_fromRound: fromEye(fromRound), u_roundHeight: (Math.hypot(...eyeOf(fromRound)) - 1) * EARTH_RADIUS, u_eyeFlat: flatEye, u_eyeRound: eyeOf(fromRound), u_round: projectionTransition,
      u_rays: eye.rays, u_toScreen: inverse3(eye.rays), u_ahead: [fromFlat[11] / unit, fromFlat[15] / unit], u_eyePlace: eye.place, u_eyeHeight: eye.height, u_groundHeight: map.getCenterElevation(),
      u_metres: metres, u_reach: reachOf(map, fov) / worldSize(map.getZoom()),
      u_pixelAngle: 1 / reachOf(map, fov) / map.getPixelRatio(), u_pixelRatio: map.getPixelRatio(),
    },
  };
}
