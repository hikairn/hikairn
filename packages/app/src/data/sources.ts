export const tileUrl = (tiles: string, z: number, x: number, y: number) =>
  tiles.replace("{z}", String(z)).replace("{x}", String(x)).replace("{y}", String(y));

/** Tiles that cover the whole world. Each need has a single source. */
export const MAP_TILES = "https://tiles.openfreemap.org/planet";
export const TRAIL_TILES = "https://tiles.openstreetmap.us/vector/trails/{z}/{x}/{y}.mvt";
export const RELIEF_TILES = "https://tiles.mapterhorn.com/{z}/{x}/{y}.webp";
export const PHOTO_TILES = "https://tiles.mapterhorn.com/imagery/{z}/{x}/{y}.webp";
/** Every antenna of OpenCelliD in one file, read a few parts at a time. */
export const ANTENNA_FILE = "https://data.source.coop/smartmaps/opencellid/cellid.pmtiles";
