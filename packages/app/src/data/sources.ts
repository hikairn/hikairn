export const tileUrl = (tiles: string, z: number, x: number, y: number) =>
  tiles.replace("{z}", String(z)).replace("{x}", String(x)).replace("{y}", String(y));

/** Tiles that cover the whole world. Each need has a single source. */
export const MAP_TILES = "https://tiles.openfreemap.org/planet";
/** Zooms of their finest tiles. Any smaller place is a part of one. */
export const [MAP_TILES_ZOOM, TRAIL_TILES_ZOOM] = [14, 14];
/** The only zoom of the tiles of hikes, about 7 km wide in the Alps, and how many are remembered. */
export const [HIKE_TILES_ZOOM, HIKE_TILES_KEPT] = [12, 256];
export const TRAIL_TILES = "https://tiles.openstreetmap.us/vector/trails/{z}/{x}/{y}.mvt";
export const RELIEF_TILES = "https://tiles.mapterhorn.com/{z}/{x}/{y}.webp";
/** Marked hikes, by a volunteer service. */
export const HIKES = "https://hiking.waymarkedtrails.org/api/v1";
export const PHOTO_TILES = "https://tiles.mapterhorn.com/imagery/{z}/{x}/{y}.webp";
