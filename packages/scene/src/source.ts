/** What the scene asks about the world, and how it wants the answers. Places are tiles of the usual web maps. */
export interface GroundSource {
  /** Heights in metres of a tile of `TILE_SIZE` pixels, row by row, or `null` where the relief is not that fine. */
  heights(zoom: number, x: number, y: number): Promise<Float32Array | null>;
  /**
   * What covers a tile of `COVER_SIZE` pixels: water in red, trees in green with `HEIGHT_STEPS` for each metre, glaciers in blue, and
   * 255 in the last. Trees may take longer to come, so they are asked for after the rest.
   */
  cover(zoom: number, x: number, y: number, withTrees: boolean): Promise<Uint8Array>;
  /** The photo that the map shows at a place, or `null` as long as it shows none. */
  photo(zoom: number, x: number, y: number): Promise<ShownPhoto | null>;
  /** Calls back each time that the map gets a photo. */
  followPhotos(follower: (zoom: number, x: number, y: number) => void): void;
}

/** Side of the pictures of what covers the ground, in pixels. */
export const COVER_SIZE = 256;
/** Steps of a tree height for each metre, up to 63 m. */
export const HEIGHT_STEPS = 4;
/** Side of the pictures of brightness, in pixels. */
export const BRIGHTNESS_SIZE = 256;

/** A photo that the map shows, for its light to be taken out. */
export interface ShownPhoto {
  /** Zoom of the photo, which may be coarser than the place it was asked for. */
  zoom: number;
  /** Square root of the light in each pixel of the place, from 1 to 255, or 0 where nothing is known. */
  brightness: Uint8Array;
  sun: PhotoSun;
}

/** Position of the sun in degrees, the azimuth being clockwise from north. */
export interface Sun {
  azimuth: number;
  altitude: number;
}

/** Where the sun was in a photo. */
export interface PhotoSun extends Sun {
  /** From 0, when the photo shows no light that the relief explains, to 1. */
  trust: number;
}
