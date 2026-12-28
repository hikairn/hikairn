/** What the scene asks about the world, and how it wants the answers. Places are tiles of the usual web maps. */
export interface GroundSource {
  /** Heights in metres of a tile of `TILE_SIZE` pixels, row by row, or `null` where the relief is not that fine. */
  heights(zoom: number, x: number, y: number): Promise<Float32Array | null>;
  /**
   * What covers a tile of `COVER_SIZE` pixels: water in red, trees in green with `HEIGHT_STEPS` for each metre, glaciers in blue, and
   * 255 in the last. Trees may take longer to come, so they are asked for after the rest.
   */
  cover(zoom: number, x: number, y: number, withTrees: boolean): Promise<Uint8Array>;
  /** Buildings of a tile of zoom `BUILDINGS_ZOOM`, or `null` where there are none. */
  buildings(x: number, y: number): Promise<BuildingShapes | null>;
}

/** Side of the pictures of what covers the ground, in pixels. */
export const COVER_SIZE = 256;
/** Steps of a tree height for each metre, up to 63 m. */
export const HEIGHT_STEPS = 4;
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
