import type { Turn } from "./pacing.ts";

/**
 * The relief that the scene has under a tile: its zoom, and which of the nine tiles around are
 * there, row by row.
 */
export interface ReliefUnder {
  zoom: number;
  beside: boolean[];
}

/**
 * What the scene asks about the world, and how it wants the answers. Places are tiles of the usual
 * web maps.
 */
export interface GroundSource {
  /** The relief of a tile and its water, or `null` where the relief is not that fine. */
  ground(zoom: number, x: number, y: number): Promise<GroundTile | null>;
  /** Zoom of the tiles of buildings. */
  buildingsZoom: number;
  /** Buildings of one of these tiles, or `null` where there are none. */
  buildings(x: number, y: number): Promise<BuildingShapes | null>;
}

/** What a tile of `TILE_SIZE` pixels says of the ground, row by row. */
export interface GroundTile {
  /** In meters. */
  heights: Float32Array;
  /** Lowest and highest of them. */
  low: number;
  high: number;
  /** Share of each pixel that water covers, up to 255. */
  water: Uint8Array;
}

/** A color to lay on the ground, from pictures that say how much of it each place gets. */
export interface CoverSource {
  /** When its pictures are made. */
  turn: Turn;
  /** Red, green and blue from 0 to 1. */
  color: readonly number[];
  /** Zoom of the pictures, and pixels across each of them. */
  zoom: number;
  size: number;
  /**
   * How much shows at a zoom of the map, up to 1, then where it starts to fade and where it is
   * gone, the center of the view being at 1, or `null` when nothing shows.
   */
  shownAt: (zoom: number) => { strength: number; reach: Ends } | null;
  /**
   * How much of the color shows where the pictures say the most, then on their limit. Without them,
   * all of it, and no limit.
   */
  inside?: number;
  limit?: number;
  /** Row by row, up to 255 where only the color is seen, or `null` where there is nothing. */
  picture(x: number, y: number): Promise<Uint8Array | null>;
}

type Ends = readonly [first: number, last: number];
/** Colors of a scale, from one end to the other. One of them is at each half and at each third. */
export const INKS = 19;
/** So many colors. Their alpha tells how much of the ground each one hides. */
type Inks = readonly string[];

/** A layer of the forecast for some time, all over the world. Colors are written as in style sheets. */
export interface ForecastSource {
  /**
   * Finest zoom of its tiles, and samples across each, those of its sides being also in the next
   * tiles.
   */
  finest: number;
  samples: number;
  /**
   * Four numbers for each sample, row by row, or `null` where nobody knows: the value at the level
   * of the sea, along a line that goes on under it, what each meter of altitude adds, the value of
   * the sample, then 1, or four times 0 where nobody knows. Where `frozen` counts, the line is the
   * height over the altitude from which it snows.
   */
  tile(zoom: number, x: number, y: number): Promise<Float32Array | null>;
  /** How far under and over a sample the line goes on, in meters. */
  reach: readonly [under: number, over: number];
  /** Whether it lies on the ground, and so never on water. */
  onLand?: boolean;
  /**
   * Values from which it shows, then from which it looks the same. In between, it changes as much
   * each time that it is so many times higher.
   */
  ends: Ends;
  /** Whether it changes as much with each unit, and not each time that the value doubles. */
  even?: boolean;
  /** Colors from one to the other. */
  inks: Inks;
  /** Colors of the slopes that are steep enough for avalanches, between two slopes in degrees. */
  steep?: { slopes: Ends; inks: Inks };
  /** Colors of what falls as snow. */
  frozen?: Inks;
  /** Color where nobody knows. */
  unknown: string;
}

/** Units across a tile of buildings. */
export const BUILDINGS_GRID = 2 ** 14;
/** Units of the height of buildings in a meter, then of a whole side that a wall faces. */
export const [HEIGHT_UNIT, SIDE_UNIT] = [10, 32_767];
/** Numbers that describe a corner of a building. */
export const CORNER_SIZE = 8;

/** Walls and roofs, as triangles. */
export interface BuildingShapes {
  /**
   * For each corner: x and y in the tile, x and y of the middle of its building, height over the
   * ground there in `HEIGHT_UNIT` (0 for the foot of a wall), side that the wall faces, east and
   * south, in `SIDE_UNIT` (0 for a roof), then 0.
   */
  corners: Int16Array;
  triangles: Uint32Array;
}

/** Position of the sun in degrees, the azimuth being clockwise from north. */
export interface Sun {
  azimuth: number;
  altitude: number;
}
