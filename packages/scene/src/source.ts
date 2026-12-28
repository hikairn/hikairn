/** What the scene asks about the world, and how it wants the answers. Places are tiles of the usual web maps. */
export interface GroundSource {
  /** Heights in metres of a tile of `TILE_SIZE` pixels, row by row, or `null` where the relief is not that fine. */
  heights(zoom: number, x: number, y: number): Promise<Float32Array | null>;
  /** Colours of the ground of a tile, `COVER_SIZE` pixels wide and opaque, up to `SOIL_ZOOM`: those that it has in full light, without its trees. */
  soil(zoom: number, x: number, y: number): Promise<Uint8Array>;
  /** What is over the ground of a tile, as large: water in red, trees in green with `HEIGHT_STEPS` for each metre, and 255 in the last. */
  cover(zoom: number, x: number, y: number): Promise<Uint8Array>;
  /** Buildings of a tile of zoom `BUILDINGS_ZOOM`, or `null` where there are none. */
  buildings(x: number, y: number): Promise<BuildingShapes | null>;
}

/** Side of the pictures of what covers the ground, in pixels, and the finest zoom of its colours. */
export const COVER_SIZE = 256;
export const SOIL_ZOOM = 13;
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
