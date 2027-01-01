import { degrees, modulo, radians } from "./numbers.ts";
import type { LonLat } from "./track.ts";

/** A tile of the usual web maps. */
export interface Place {
  zoom: number;
  x: number;
  y: number;
}

/** Pixels across a tile of relief or of pictures. */
export const TILE_SIZE = 512;
/**
 * Mean radius, in meters. The map places heights with it, so anything else would sink into the
 * ground or float over it.
 */
export const EARTH_RADIUS = 6_371_008.8;
export const EARTH_CIRCUMFERENCE = 2 * Math.PI * EARTH_RADIUS;
/**
 * Latitude where flat maps end, in degrees, rounded down to be on them. Further to a pole, the map
 * keeps the same scale.
 */
export const LAST_LATITUDE = 85.0511;
/** Meters on the ground for the width of the world, at a latitude. */
export const worldMeters = (latitude: number) =>
  EARTH_CIRCUMFERENCE * Math.cos(radians(Math.min(Math.abs(latitude), LAST_LATITUDE)));

/** Meters on the ground for a pixel of a zoom, at a latitude. */
export const pixelMeters = (latitude: number, zoom: number) =>
  worldMeters(latitude) / 2 ** zoom / TILE_SIZE;

/** Column or row of the tile that holds a pixel. */
export const tileOf = (pixel: number) => Math.floor(pixel / TILE_SIZE);

/** Latitude of a place on a flat map, from 0 in the north to 1 in the south, in radians. */
export const latitudeAt = (y: number) => Math.atan(Math.sinh((0.5 - y) * 2 * Math.PI));

export function toTile([lon, lat]: LonLat, zoom: number): [x: number, y: number] {
  const scale = 2 ** zoom;
  const y = Math.asinh(Math.tan(radians(lat))) / Math.PI;
  return [((lon + 180) / 360) * scale, ((1 - y) / 2) * scale];
}

export const fromTile = ([x, y]: readonly [x: number, y: number], zoom: number): LonLat => [
  (x / 2 ** zoom - 0.5) * 360,
  degrees(latitudeAt(y / 2 ** zoom)),
];

/**
 * The tile that holds a place, in the copy of the world that has files, then where the place is in
 * it.
 */
export function tileAt(place: LonLat, zoom: number) {
  const [column, row] = toTile(place, zoom);
  const [x, y] = [Math.floor(column), Math.floor(row)];
  return { x: modulo(x, 2 ** zoom), y, within: [column - x, row - y] as const };
}

/** An address with its parts, each of them written between braces. */
export const fillIn = (address: string, parts: Record<string, string | number>) =>
  address.replace(/{(\w+)}/g, (_, part) => `${parts[part]}`);

/** The four tiles of the next zoom, row by row. */
export const quartersOf = ({ zoom, x, y }: Place): Place[] =>
  [0, 1, 2, 3].map((i) => ({ zoom: zoom + 1, x: 2 * x + (i % 2), y: 2 * y + (i >> 1) }));

/** The tile itself, or the one that holds it at the finest zoom that exists. */
export function heldBy({ zoom, x, y }: Place, finest: number): Place {
  const up = Math.max(zoom - finest, 0);
  return { zoom: zoom - up, x: x >> up, y: y >> up };
}

/** The tiles that hold some others at the finest zoom that exists, each one once. */
export const allHeldBy = (tiles: Place[], finest: number) => [
  ...new Map(
    tiles
      .map((tile) => heldBy(tile, finest))
      .map((place) => [`${place.zoom}/${place.x}/${place.y}`, place]),
  ).values(),
];

/** Whether a tile is a part of another one, or the same. */
export function isIn(tile: Place, wide: Place) {
  const { zoom, x, y } = heldBy(tile, wide.zoom);
  return zoom === wide.zoom && x === wide.x && y === wide.y;
}

/** Where a tile is from another one, which is 1 wide: its north west corner, then its width. */
export function partOf({ zoom, x, y }: Place, other: Place): [x: number, y: number, size: number] {
  const size = 2 ** (other.zoom - zoom);
  return [x * size - other.x, y * size - other.y, size];
}

/** More than the finest zoom. */
const ZOOMS = 32;
/** A number for each tile, shared by the copies of the world side by side. */
export const numberOf = ({ zoom, x, y }: Place) =>
  (y * 2 ** zoom + modulo(x, 2 ** zoom)) * ZOOMS + zoom;

/** Meters across a tile, at its middle. */
export const metersAcross = ({ zoom, x, y }: Place) =>
  worldMeters(fromTile([x, y + 0.5], zoom)[1]) / 2 ** zoom;

/** Columns and rows of a square of tiles, row by row. */
export const squareOf = (west: number, north: number, across: number) =>
  Array.from({ length: across * across }, (_, i): [x: number, y: number] => [
    west + (i % across),
    north + Math.floor(i / across),
  ]);

/** North west corner of a tile from an origin, then its width, the world being 1 wide. */
export function cornerFrom(
  [left, top]: readonly number[],
  { zoom, x, y }: Place,
): [x: number, y: number, size: number] {
  const size = 1 / 2 ** zoom;
  return [x * size - left, y * size - top, size];
}
