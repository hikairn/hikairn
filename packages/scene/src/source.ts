/** What the scene asks about the world, and how it wants the answers. Places are tiles of the usual web maps. */
export interface GroundSource {
  /** Heights in metres of a tile of `TILE_SIZE` pixels, row by row, or `null` where the relief is not that fine. */
  heights(zoom: number, x: number, y: number): Promise<Float32Array | null>;
  /**
   * The ground of a tile of `TILE_SIZE` pixels, up to `SOIL_FINEST`, on four bytes: its colour in full light, without its ice, then 192 for bare
   * ground, up to 255 for plants and down to 129 for ice.
   */
  soil(zoom: number, x: number, y: number): Promise<Uint8Array>;
  /** What is over it, up to `COVER_FINEST`, on two bytes: water from 128 for none to 255, and height of the trees with `HEIGHT_STEPS` for each metre. */
  cover(zoom: number, x: number, y: number): Promise<Uint8Array>;
  /** Buildings of a tile of zoom `BUILDINGS_ZOOM`, or `null` where there are none. */
  buildings(x: number, y: number): Promise<BuildingShapes | null>;
}

/** Finest zooms of the ground, whose pixels are 10 m wide, and of what is over it, whose pixels are as large as a tree. */
export const SOIL_FINEST = 12;
export const COVER_FINEST = 13;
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
