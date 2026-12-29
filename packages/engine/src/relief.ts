import type { LonLat } from "./track.ts";

export const TILE_SIZE = 512;
/** Mean radius, in metres. The map places heights with it, so anything else would sink into the ground or float over it. */
export const EARTH_RADIUS = 6_371_008.8;
export const EARTH_CIRCUMFERENCE = 2 * Math.PI * EARTH_RADIUS;
/** Metres on the ground for the width of the world, at a latitude. */
export const worldMetres = (latitude: number) => EARTH_CIRCUMFERENCE * Math.cos((latitude * Math.PI) / 180);

/** Zoom fine enough to judge exposure, about 3 m per pixel in the Alps. */
export const FINE = 14;
/** Zoom that exists for the whole world, about 14 m per pixel in the Alps. */
export const WORLD_ZOOM = 12;

/** Returns the elevations of a tile, row by row, or `null` when the tile does not exist. */
type TileLoader = (z: number, x: number, y: number) => Promise<Float32Array | null>;

/** The remainder, never below 0. */
export const modulo = (value: number, by: number) => ((value % by) + by) % by;

export function toTile([lon, lat]: LonLat, zoom: number): [x: number, y: number] {
  const scale = 2 ** zoom;
  const y = Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI;
  return [((lon + 180) / 360) * scale, ((1 - y) / 2) * scale];
}

export const fromTile = ([x, y]: readonly [x: number, y: number], zoom: number): LonLat =>
  [(x / 2 ** zoom - 0.5) * 360, (Math.atan(Math.sinh((0.5 - y / 2 ** zoom) * 2 * Math.PI)) * 180) / Math.PI];

/** Height between four pixels, from the two above to the two below. */
function between(a: number, b: number, c: number, d: number, across: number, down: number) {
  const upper = a + (b - a) * across;
  const lower = c + (d - c) * across;
  return upper + (lower - upper) * down;
}

/** Heights around some points, read without waiting. Positions are counted in tiles of the finest zoom. */
export class Heights {
  /** Tiles of each zoom, finest first, by their column and row. */
  private levels: { zoom: number; scale: number; tiles: Map<number, Float32Array>; column: number; row: number; tile?: Float32Array }[];

  constructor(levels: { zoom: number; tiles: Map<number, Float32Array> }[]) {
    this.levels = levels.map((level) => ({ ...level, scale: 2 ** (level.zoom - levels[0].zoom), column: NaN, row: NaN }));
  }

  /** Whether the relief is fine enough here to judge exposure. */
  isFine(point: LonLat) {
    const [x, y] = this.locate(point);
    return this.levels.find((level) => this.tileAt(level, Math.floor(x * level.scale), Math.floor(y * level.scale)))?.zoom === FINE;
  }

  /** Elevation in metres, interpolated between pixels. Tiles of open sea do not exist, so nothing means sea level. */
  elevation = (point: LonLat) => this.read(...this.locate(point));

  /** Reads elevations some metres east and north of a point, close enough for the ground to be flat on a map. */
  around(point: LonLat) {
    const [x, y] = this.locate(point);
    const tiles = 2 ** this.levels[0].zoom / worldMetres(point[1]);
    return (east: number, north: number) => this.read(x + east * tiles, y - north * tiles);
  }

  private locate = (point: LonLat) => toTile(point, this.levels[0].zoom);

  /** Elevations are mostly read in the same tile as the one before. */
  private tileAt(level: Heights["levels"][number], column: number, row: number) {
    if (column !== level.column || row !== level.row) Object.assign(level, { column, row, tile: level.tiles.get(keyOf(level.zoom, column, row)) });
    return level.tile;
  }

  private read(x: number, y: number): number {
    for (const level of this.levels) {
      const [column, row] = [Math.floor(x * level.scale), Math.floor(y * level.scale)];
      const tile = this.tileAt(level, column, row);
      if (!tile) continue;
      const px = (x * level.scale - column) * TILE_SIZE - 0.5;
      const py = (y * level.scale - row) * TILE_SIZE - 0.5;
      const [left, top] = [Math.floor(px), Math.floor(py)];
      // Nearly always, all four are in the tile. Ratings read millions of them.
      if (left >= 0 && top >= 0 && left < TILE_SIZE - 1 && top < TILE_SIZE - 1) {
        const at = top * TILE_SIZE + left;
        return between(tile[at], tile[at + 1], tile[at + TILE_SIZE], tile[at + TILE_SIZE + 1], px - left, py - top);
      }
      /** Past a missing neighbour, the edge is repeated. */
      const pixel = (across: number, down: number) => {
        const [aside, below] = [Math.floor(across / TILE_SIZE), Math.floor(down / TILE_SIZE)];
        const beside = aside || below ? level.tiles.get(keyOf(level.zoom, column + aside, row + below)) : tile;
        if (beside) return beside[(down - below * TILE_SIZE) * TILE_SIZE + across - aside * TILE_SIZE];
        const inside = (place: number) => Math.min(Math.max(place, 0), TILE_SIZE - 1);
        return tile[inside(down) * TILE_SIZE + inside(across)];
      };
      return between(pixel(left, top), pixel(left + 1, top), pixel(left, top + 1), pixel(left + 1, top + 1), px - left, py - top);
    }
    return 0;
  }
}

const keyOf = (zoom: number, column: number, row: number) => column * 2 ** zoom + row;

/** Loads the relief around a line. It keeps nothing: remembering the last tiles is up to the loader. */
export class Relief {
  private load: TileLoader;
  /** Zooms to read, finest first. */
  private zooms: number[];

  /** Where the finest zoom asked for does not exist, the next ones stand in, down to the one of the whole world. */
  constructor(load: TileLoader, finest = FINE) {
    this.load = load;
    this.zooms = Array.from({ length: Math.max(finest - WORLD_ZOOM, 0) + 1 }, (_, i) => finest - i);
  }

  /** Loads the finest tiles within `margin` metres of the points. */
  async near(points: Iterable<LonLat>, margin = 0) {
    const [finest] = this.zooms;
    const levels = this.zooms.map((zoom) => ({ zoom, tiles: new Map<number, Float32Array>() }));
    const wanted = new Map<number, [x: number, y: number]>();
    for (const [lon, lat] of points) {
      const dLat = (margin / EARTH_CIRCUMFERENCE) * 360;
      const dLon = dLat / Math.cos((lat * Math.PI) / 180);
      const [west, north] = toTile([lon - dLon, lat + dLat], finest);
      const [east, south] = toTile([lon + dLon, lat - dLat], finest);
      for (let x = Math.floor(west); x <= east; x++) {
        for (let y = Math.floor(north); y <= south; y++) wanted.set(keyOf(finest, x, y), [x, y]);
      }
    }
    await Promise.all([...wanted.values()].map(async ([x, y]) => {
      for (const { zoom, tiles } of levels) {
        const [column, row] = [x >> (finest - zoom), y >> (finest - zoom)];
        const tile = await this.load(zoom, column, row);
        if (tile) return void tiles.set(keyOf(zoom, column, row), tile);
      }
    }));
    return new Heights(levels);
  }
}
