import { clamp, mixFour, radians } from "./numbers.ts";
import { EARTH_CIRCUMFERENCE, TILE_SIZE, tileOf, toTile, worldMeters } from "./tiles.ts";
import type { LonLat } from "./track.ts";
import { FINE, WORLD_ZOOM } from "./zooms.ts";

/** Returns the elevations of a tile, row by row, or `null` when the tile does not exist. */
type TileLoader = (z: number, x: number, y: number) => Promise<Float32Array | null>;

interface Tile {
  x: number;
  y: number;
}
/** Latitude up to which the relief was measured, in degrees. The last meters before 85 hold nothing. */
const MEASURED = 84.999;

/**
 * The row of pixels of the world that tells the heights of another one. Beyond the last row that
 * was measured, the ground goes on as it is up to the pole.
 */
export function measuredRow(zoom: number, row: number) {
  const rows = TILE_SIZE * 2 ** zoom;
  const first = Math.ceil(toTile([0, MEASURED], 0)[1] * rows);
  return clamp(row, first, rows - 1 - first);
}

/** Half a pixel, in tiles. */
const EDGE = 0.5 / TILE_SIZE;

/** Pixels of the relief of a zoom, by their column and row across the world. */
export class Grid {
  readonly zoom: number;
  private tiles: Map<number, Float32Array>;
  private last = { column: NaN, row: NaN, tile: undefined as Float32Array | undefined };

  constructor(zoom: number, tiles: Map<number, Float32Array>) {
    this.zoom = zoom;
    this.tiles = tiles;
  }

  /** A tile, if it is there. Most are asked for several times in a row. */
  tileAt(column: number, row: number) {
    const { last } = this;
    if (column !== last.column || row !== last.row)
      [last.column, last.row, last.tile] = [
        column,
        row,
        this.tiles.get(keyOf(this.zoom, column, row)),
      ];
    return last.tile;
  }

  height(column: number, row: number): number | undefined {
    const [x, y] = [tileOf(column), tileOf(row)];
    return this.tileAt(x, y)?.[(row - y * TILE_SIZE) * TILE_SIZE + column - x * TILE_SIZE];
  }
}

/**
 * Heights around some points, read without waiting. Positions are counted in tiles of the finest
 * zoom.
 */
export class Heights {
  /** The relief of each zoom, finest first, and how many of its tiles are in one of the finest. */
  private levels: { grid: Grid; scale: number }[];

  /** The tile beyond which nothing is known, unless one beside it is there. */
  private home?: Tile;

  constructor(levels: { zoom: number; tiles: Map<number, Float32Array> }[], home?: Tile) {
    this.home = home;
    this.levels = levels.map(({ zoom, tiles }) => ({
      grid: new Grid(zoom, tiles),
      scale: 2 ** (zoom - levels[0].zoom),
    }));
  }

  /** The finest relief that is there at a point. */
  gridAt(point: LonLat) {
    const [x, y] = this.locate(point);
    return this.levels.find(({ grid, scale }) =>
      grid.tileAt(Math.floor(x * scale), Math.floor(y * scale)),
    )?.grid;
  }

  /** Whether the relief is fine enough here to judge exposure. */
  isFine = (point: LonLat) => this.gridAt(point)?.zoom === FINE;

  /**
   * Elevation in meters, interpolated between pixels. Tiles of open sea do not exist, so nothing
   * means sea level.
   */
  elevation = (point: LonLat) => this.read(...this.locate(point));

  /**
   * Reads elevations some meters east and north of a point, close enough for the ground to be flat
   * on a map.
   */
  around(point: LonLat) {
    const [x, y] = this.locate(point);
    const tiles = 2 ** this.levels[0].grid.zoom / worldMeters(point[1]);
    return (east: number, north: number) => this.read(x + east * tiles, y - north * tiles);
  }

  private locate = (point: LonLat) => toTile(point, this.levels[0].grid.zoom);

  private read(x: number, y: number): number {
    for (const { grid, scale } of this.levels) {
      const [column, row] = [Math.floor(x * scale), Math.floor(y * scale)];
      const tile = grid.tileAt(column, row);
      if (!tile) continue;
      const px = (x * scale - column) * TILE_SIZE - 0.5;
      const py = (y * scale - row) * TILE_SIZE - 0.5;
      const [left, top] = [Math.floor(px), Math.floor(py)];
      // Nearly always, all four are in the tile. Ratings read millions of them.
      if (left >= 0 && top >= 0 && left < TILE_SIZE - 1 && top < TILE_SIZE - 1) {
        const at = top * TILE_SIZE + left;
        return mixFour(
          tile[at],
          tile[at + 1],
          tile[at + TILE_SIZE],
          tile[at + TILE_SIZE + 1],
          px - left,
          py - top,
        );
      }
      /** Past a missing neighbor, the edge is repeated. */
      const pixel = (across: number, down: number) => {
        const inside = (place: number) => clamp(place, 0, TILE_SIZE - 1);
        return (
          grid.height(column * TILE_SIZE + across, row * TILE_SIZE + down) ??
          tile[inside(down) * TILE_SIZE + inside(across)]
        );
      };
      return mixFour(
        pixel(left, top),
        pixel(left + 1, top),
        pixel(left, top + 1),
        pixel(left + 1, top + 1),
        px - left,
        py - top,
      );
    }
    if (!this.home) return 0;
    // As for its pixels, the edge is repeated, so that no fall is made up there.
    const inside = (at: number, from: number) => clamp(at, from + EDGE, from + 1 - EDGE);
    const [column, row] = [inside(x, this.home.x), inside(y, this.home.y)];
    return column === x && row === y ? 0 : this.read(column, row);
  }
}

const keyOf = (zoom: number, column: number, row: number) => column * 2 ** zoom + row;

/** Loads the relief around a line. It keeps nothing: remembering the last tiles is up to the loader. */
export class Relief {
  private load: TileLoader;
  /** Zooms to read, finest first. */
  private zooms: number[];
  private home?: Tile;

  /**
   * Where the finest zoom asked for does not exist, the next ones stand in, down to the one of the
   * whole world. With a `home`, only that tile is sure to be there.
   */
  constructor(load: TileLoader, finest = FINE, home?: Tile) {
    this.load = load;
    this.home = home;
    this.zooms = Array.from({ length: Math.max(finest - WORLD_ZOOM, 0) + 1 }, (_, i) => finest - i);
  }

  /** Loads the finest tiles within `margin` meters of the points. */
  async near(points: Iterable<LonLat>, margin = 0) {
    const [finest] = this.zooms;
    const levels = this.zooms.map((zoom) => ({ zoom, tiles: new Map<number, Float32Array>() }));
    const wanted = new Map<number, [x: number, y: number]>();
    for (const [lon, lat] of points) {
      const dLat = (margin / EARTH_CIRCUMFERENCE) * 360;
      const dLon = dLat / Math.cos(radians(lat));
      const [west, north] = toTile([lon - dLon, lat + dLat], finest);
      const [east, south] = toTile([lon + dLon, lat - dLat], finest);
      for (let x = Math.floor(west); x <= east; x++) {
        for (let y = Math.floor(north); y <= south; y++) wanted.set(keyOf(finest, x, y), [x, y]);
      }
    }
    await Promise.all(
      [...wanted.values()].map(async ([x, y]) => {
        for (const { zoom, tiles } of levels) {
          const [column, row] = [x >> (finest - zoom), y >> (finest - zoom)];
          const tile = await this.load(zoom, column, row);
          if (tile) return void tiles.set(keyOf(zoom, column, row), tile);
        }
      }),
    );
    return new Heights(levels, this.home);
  }
}
