import type { CustomRenderMethodInput, Map as MapLibre } from "maplibre-gl";
import * as twgl from "twgl.js";
import { centreGround, reachOf, worldMetres, worldSize } from "./camera.ts";

/** Places are given as on a flat map, from an origin close to the view, the world being 1 wide. */
export const placeShader = `
const float PI = 3.14159265;
const float EARTH_RADIUS = 6371008.8;
const float EARTH_CIRCUMFERENCE = 40075017.0;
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
uniform mat4 u_fromFlat;
uniform mat4 u_fromRound;
uniform vec3 u_eyeFlat;
uniform vec3 u_eyeRound;
/** Angle of a pixel of the screen. */
uniform float u_pixelAngle;

struct Seen {
  vec2 place;
  float height;
  /** Way from the eye in metres: east, south and up as felt at the place. */
  vec3 path;
  float eyeHeight;
};

vec2 placeOnGlobe(vec3 point) {
  return vec2(atan(point.x, point.z) / (2.0 * PI), 0.5 - u_origin - atanh(point.y / length(point)) / (2.0 * PI));
}

Seen lookAt(vec3 screen) {
  vec4 point = u_fromFlat * vec4(screen, 1.0);
  vec3 flatPoint = point.xyz / point.w;
  Seen seen = Seen(flatPoint.xy, flatPoint.z * u_metres, (flatPoint - u_eyeFlat) * u_metres, u_eyeFlat.z * u_metres);
  if (u_round == 0.0) return seen;
  point = u_fromRound * vec4(screen, 1.0);
  vec3 roundPoint = point.xyz / point.w;
  vec2 place = placeOnGlobe(roundPoint);
  return Seen(
    mix(seen.place, place, u_round), mix(seen.height, (length(roundPoint) - 1.0) * EARTH_RADIUS, u_round),
    mix(seen.path, (roundPoint - u_eyeRound) * axesAt(place) * EARTH_RADIUS, u_round), mix(seen.eyeHeight, (length(u_eyeRound) - 1.0) * EARTH_RADIUS, u_round));
}`;

const { m4 } = twgl;
/** Inverts in double precision, as single precision makes the ground shake. */
const invert = (matrix: number[]) => m4.inverse(matrix, Array(16)) as number[];
/** The camera is where every line of sight meets. */
const eyeOf = (inverse: number[]) => [8, 9, 10].map((i) => inverse[i] / inverse[11]);

export type View = ReturnType<typeof viewOf>;

export function viewOf(map: MapLibre, { fov, defaultProjectionData: { mainMatrix, fallbackMatrix, projectionTransition } }: CustomRenderMethodInput) {
  const origin = centreGround(map);
  const toFlat = m4.multiply(Array.from(fallbackMatrix), m4.translation([origin[0], origin[1], 0], Array(16)), Array(16)) as number[];
  const fromFlat = invert(toFlat);
  const longitude = (origin[0] - 0.5) * 2 * Math.PI;
  const toRound = m4.multiply(Array.from(mainMatrix), m4.rotationY(longitude, Array(16)), Array(16)) as number[];
  const fromRound = projectionTransition ? invert(toRound) : fromFlat;
  return {
    origin,
    uniforms: {
      u_toFlat: toFlat, u_toRound: toRound, u_fromFlat: fromFlat, u_fromRound: fromRound, u_eyeFlat: eyeOf(fromFlat), u_eyeRound: eyeOf(fromRound), u_round: projectionTransition,
      u_metres: worldMetres(map), u_reach: reachOf(map, fov) / worldSize(map),
      u_pixelAngle: 1 / reachOf(map, fov) / map.getPixelRatio(),
    },
  };
}
