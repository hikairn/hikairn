import { EARTH_CIRCUMFERENCE, EARTH_RADIUS, float, latitudeAt, worldMeters } from "@hikairn/engine";
import type { CustomRenderMethodInput, Map as MapLibre } from "maplibre-gl";
import * as twgl from "twgl.js";
import { centerGround, reachOf, worldSize } from "./camera.ts";

/** Places are given as on a flat map, from an origin close to the view, the world being 1 wide. */
export const placeShader = `
const float PI = 3.14159265;
const float EARTH_RADIUS = ${EARTH_RADIUS};
const float EARTH_CIRCUMFERENCE = ${float(EARTH_CIRCUMFERENCE)};
/** Latitude of the origin on a flat map, from 0 in the north to 1 in the south. */
uniform float u_origin;

float stretchedLatitude(vec2 place) { return (0.5 - u_origin - place.y) * 2.0 * PI; }

/** Meters on the ground for the width of the world. */
float metersAt(vec2 place) { return EARTH_CIRCUMFERENCE / cosh(stretchedLatitude(place)); }

/** East, south and up at a place, seen from the center of the Earth. */
mat3 axesAt(vec2 place) {
  float longitude = place.x * 2.0 * PI;
  float latitude = stretchedLatitude(place);
  vec3 east = vec3(cos(longitude), 0.0, -sin(longitude));
  vec3 up = vec3(vec2(sin(longitude), cos(longitude)) / cosh(latitude), tanh(latitude)).xzy;
  return mat3(east, cross(east, up), up);
}`;

/** Finds where places of the globe are on the screen. */
export const projectShader = `
/** From meters east, south and up of the origin to the screen. */
uniform mat4 u_toScreen;
uniform vec3 u_eye;
uniform float u_meters;
/** Distance from the eye to the center of the view, the world being 1 wide. */
uniform float u_reach;
/** Level that suits the center of the view. */
uniform float u_level;

/**
 * The sine, or the hyperbolic one for a sign of 1. Graphics cards are not precise enough for the
 * small angles of a close view.
 */
float sineOf(float angle, float sign) {
  float square = sign * angle * angle;
  if (abs(angle) < 0.1) return angle * (1.0 + square / 6.0 * (1.0 + square / 20.0));
  return sign < 0.0 ? sin(angle) : sinh(angle);
}

/**
 * A place in meters east, south and up of the origin. Written with differences only, as those from
 * the center of the Earth are too large.
 */
vec3 pointAt(vec2 place, float height) {
  float from = stretchedLatitude(vec2(0.0));
  float to = stretchedLatitude(place);
  float east = sineOf(PI * place.x, -1.0);
  float north = sineOf(-PI * place.y, 1.0);
  float turned = 2.0 * east * east / cosh(to);
  float both = cosh(from) * cosh(to);
  vec3 way = vec3(
    2.0 * east * cos(PI * place.x) / cosh(to),
    -2.0 * cosh(0.5 * (from + to)) * north / both - turned * tanh(from),
    -2.0 * north * north / both - turned / cosh(from));
  return way * (EARTH_RADIUS + height) + vec3(0.0, 0.0, height);
}

vec4 screenOf(vec3 point) { return u_toScreen * vec4(point, 1.0); }

/** Way from the eye to a point: east, south and up as they are felt at \`there\`. */
vec3 wayTo(vec3 point, vec2 there) { return (axesAt(vec2(0.0)) * (point - u_eye)) * axesAt(there); }

/** Level of the relief that suits a distance in meters. Its pixels are about two on the screen. */
float levelFrom(float distance) {
  return max(u_level + log2(distance / u_meters / u_reach), 0.0);
}`;

const { m4, v3 } = twgl;
/**
 * What a matrix to the screen tells of the eye: where it is, as every line of sight meets there,
 * and the way back from the screen. All in double precision, as single precision makes the ground
 * shake.
 */
function eyeOf(toScreen: number[]) {
  const back = m4.inverse(toScreen, Array(16)) as number[];
  const at = [8, 9, 10].map((i) => back[i] / back[11]);
  return { at, back };
}
type Eye = ReturnType<typeof eyeOf>;

/** East, south and up at a place, seen from the center of the Earth. */
function axesAt([x, y]: number[]) {
  const [longitude, latitude] = [x * 2 * Math.PI, latitudeAt(y)];
  const east = [Math.cos(longitude), 0, -Math.sin(longitude)];
  const up = [
    Math.sin(longitude) * Math.cos(latitude),
    Math.sin(latitude),
    Math.cos(longitude) * Math.cos(latitude),
  ];
  return [east, v3.cross(east, up, Array(3)) as number[], up];
}

/**
 * Directions of the middle of the screen, then what a step to its right and to its top adds, along
 * some axes.
 */
function raysFrom({ at, back }: Eye, axes: number[][]) {
  const [middle, right, top] = [
    [0, 0, 1],
    [1, 0, 1],
    [0, 1, 1],
  ].map((point) => {
    const way = (m4.transformPoint(back, point, Array(3)) as number[]).map(
      (value, i) => value - at[i],
    );
    return axes.map((axis) => v3.dot(axis, way));
  });
  const size = Math.hypot(...middle);
  return [
    right.map((value, i) => value - middle[i]),
    top.map((value, i) => value - middle[i]),
    middle,
  ]
    .flat()
    .map((value) => value / size);
}

export type View = ReturnType<typeof viewOf>;

/** Meters by which what stands in a square may leave it. */
const OUTSIDE = 30;

/**
 * Tells how far the view shows a square of the world, given by its north west corner and its width,
 * or `null` when it does not. In meters along the line of sight, from the lowest and the highest
 * ground around.
 */
export function sightOf(
  { origin, uniforms: { u_toScreen: matrix, u_meters: meters } }: View,
  [low, high]: readonly [number, number],
) {
  const [ahead, ...sides] = [
    [0, 0],
    [0, 1],
    [0, -1],
    [1, 1],
    [1, -1],
  ].map(([axis, sign]) => {
    const plane = [0, 4, 8, 12].map((i) => matrix[i + 3] + sign * matrix[i + axis]);
    const length = Math.hypot(...plane.slice(0, 3));
    return plane.map((value) => value / length);
  });
  const frame = axesAt([0, origin[1]]);
  const middle = 1 + (low + high) / 2 / EARTH_RADIUS;
  return (corner: readonly number[], size: number) => {
    const [, , up] = axesAt([corner[0] + size / 2 - origin[0], corner[1] + size / 2]);
    const point = frame.map(
      (axis) =>
        v3.dot(
          axis,
          up.map((value, i) => value * middle - frame[2][i]),
        ) * EARTH_RADIUS,
    );
    const radius = Math.hypot(size * Math.SQRT1_2 * meters, (high - low) / 2) + OUTSIDE;
    const [away, ...inside] = [ahead, ...sides].map(
      ([a, b, c, d]) => a * point[0] + b * point[1] + c * point[2] + d,
    );
    return inside.some((distance) => distance < -radius) ? null : away - radius;
  };
}

/**
 * The same for the flat map, seen straight from above: the way from a place to the screen, and how
 * far the center is.
 */
export function flatViewOf(
  map: MapLibre,
  { defaultProjectionData: { mainMatrix } }: CustomRenderMethodInput,
) {
  const origin = centerGround(map);
  return {
    origin,
    uniforms: {
      // From the origin, as a place in the world is too long a number for the graphics card.
      u_toScreen: m4.translate(Array.from(mainMatrix), [...origin, 0], Array(16)) as number[],
      u_eyePlace: [0, 0],
      u_meters: worldMeters(map.getCenter().lat),
      u_reach: reachOf(map) / worldSize(map.getZoom()),
      u_pixelRatio: map.getPixelRatio(),
    },
  };
}

export function viewOf(
  map: MapLibre,
  { defaultProjectionData: { mainMatrix } }: CustomRenderMethodInput,
) {
  const origin = centerGround(map);
  const frame = axesAt([0, origin[1]]);
  const toWorld = [
    ...frame.flatMap((axis) => [...axis.map((value) => value / EARTH_RADIUS), 0]),
    ...frame[2],
    1,
  ];
  const turned = m4.multiply(
    Array.from(mainMatrix),
    m4.rotationY((origin[0] - 0.5) * 2 * Math.PI, Array(16)),
    Array(16),
  ) as number[];
  const toScreen = m4.multiply(turned, toWorld, Array(16)) as number[];
  const eye = eyeOf(toScreen);
  const [x, y, z] = m4.transformPoint(toWorld, eye.at, Array(3)) as number[];
  const away = Math.hypot(x, y, z);
  const place = [
    Math.atan2(x, z) / (2 * Math.PI),
    0.5 - origin[1] - Math.atanh(y / away) / (2 * Math.PI),
  ];
  const felt = axesAt([place[0], place[1] + origin[1]]).map((axis) =>
    frame.map((own) => v3.dot(own, axis)),
  );
  return {
    origin,
    uniforms: {
      u_toScreen: toScreen,
      u_eye: eye.at,
      u_rays: raysFrom(eye, felt),
      u_eyePlace: place,
      u_eyeHeight: (away - 1) * EARTH_RADIUS,
      u_groundHeight: map.getCenterElevation(),
      u_meters: worldMeters(map.getCenter().lat),
      u_reach: reachOf(map) / worldSize(map.getZoom()),
      u_pixelAngle: 1 / reachOf(map) / map.getPixelRatio(),
      u_pixelRatio: map.getPixelRatio(),
    },
  };
}
