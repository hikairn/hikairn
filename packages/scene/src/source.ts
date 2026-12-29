/** What the scene asks about the world, and how it wants the answers. Places are tiles of the usual web maps. */
export interface GroundSource {
  /** The relief of a tile and its water, or `null` where the relief is not that fine. */
  ground(zoom: number, x: number, y: number): Promise<GroundTile | null>;
  /** Buildings of a tile of zoom `BUILDINGS_ZOOM`, or `null` where there are none. */
  buildings(x: number, y: number): Promise<BuildingShapes | null>;
}

/** What a tile of `TILE_SIZE` pixels says of the ground, row by row. */
export interface GroundTile {
  /** In metres. */
  heights: Float32Array;
  /** Share of each pixel that water covers, from 128 for none to 255. Lower is for what is not known. */
  water: Uint8Array;
}

/** A colour to lay on the ground, from pictures that say how much of it each place gets, by their opacity. */
export interface CoverSource {
  /** Red, green and blue from 0 to 1. */
  colour: readonly number[];
  /** Zoom of the pictures, and pixels across each of them. */
  zoom: number;
  size: number;
  /** How far it shows at a zoom of the map, the centre of the view being at 1. */
  reach: (zoom: number) => number;
  picture(x: number, y: number): Promise<ImageBitmap | null>;
}

/** Zoom of the tiles of buildings, and units across one of them. */
export const BUILDINGS_ZOOM = 14;
export const BUILDINGS_GRID = 2 ** 14;
/** Numbers that describe a corner of a building. */
export const CORNER_SIZE = 8;

/** Walls and roofs, as triangles. */
export interface BuildingShapes {
  /**
   * For each corner: its place in the tile, that of the middle of its building, its height over the ground of this middle in decimetres,
   * or 0 for the foot of a wall, then the side that the wall turns, east and south, as parts of 32767. The side of a roof is 0, and so is
   * the last number.
   */
  corners: Int16Array;
  triangles: Uint32Array;
}

/** Waiting time before what failed is asked again, in milliseconds. */
export const RETRY = 5000;

/** Position of the sun in degrees, the azimuth being clockwise from north. */
export interface Sun {
  azimuth: number;
  altitude: number;
}
