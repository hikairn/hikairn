import { degrees, radians } from "./numbers.ts";
import type { LonLat } from "./track.ts";

/** A tile of the usual web maps. */
export interface Place {
  zoom: number;
  x: number;
  y: number;
}

/** Pixels across a tile of relief or of pictures. */
export const TILE_SIZE = 512;
/** Mean radius, in meters. The map places heights with it, so anything else would sink into the ground or float over it. */
export const EARTH_RADIUS = 6_371_008.8;
export const EARTH_CIRCUMFERENCE = 2 * Math.PI * EARTH_RADIUS;
/** Meters on the ground for the width of the world, at a latitude. */
export const worldMeters = (latitude: number) => EARTH_CIRCUMFERENCE * Math.cos(radians(latitude));

/** Latitude of a place on a flat map, from 0 in the north to 1 in the south, in radians. */
export const latitudeAt = (y: number) => Math.atan(Math.sinh((0.5 - y) * 2 * Math.PI));

export function toTile([lon, lat]: LonLat, zoom: number): [x: number, y: number] {
  const scale = 2 ** zoom;
  const y = Math.asinh(Math.tan(radians(lat))) / Math.PI;
  return [((lon + 180) / 360) * scale, ((1 - y) / 2) * scale];
}

export const fromTile = ([x, y]: readonly [x: number, y: number], zoom: number): LonLat => [(x / 2 ** zoom - 0.5) * 360, degrees(latitudeAt(y / 2 ** zoom))];

/** The four tiles of the next zoom, row by row. */
export const quartersOf = ({ zoom, x, y }: Place): Place[] =>
  [0, 1, 2, 3].map((i) => ({ zoom: zoom + 1, x: 2 * x + (i % 2), y: 2 * y + (i >> 1) }));

/** The tile itself, or the one that holds it at the finest zoom that exists. */
export function heldBy({ zoom, x, y }: Place, finest: number): Place {
  const up = Math.max(zoom - finest, 0);
  return { zoom: zoom - up, x: x >> up, y: y >> up };
}

/** Columns and rows of a square of tiles, row by row. */
export const squareOf = (west: number, north: number, across: number) =>
  Array.from({ length: across * across }, (_, i): [x: number, y: number] => [west + (i % across), north + Math.floor(i / across)]);

/** North west corner of a tile from an origin, then its width, the world being 1 wide. */
export function cornerFrom([left, top]: readonly number[], { zoom, x, y }: Place): [x: number, y: number, size: number] {
  const size = 1 / 2 ** zoom;
  return [x * size - left, y * size - top, size];
}
