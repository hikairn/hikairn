export const tileUrl = (tiles: string, z: number, x: number, y: number) =>
  tiles.replace("{z}", String(z)).replace("{x}", String(x)).replace("{y}", String(y));

/** Tiles that cover the whole world. Each need has a single source. */
export const MAP_TILES = "https://tiles.openfreemap.org/planet";
/** Zooms of their finest tiles. Any smaller place is a part of one. */
export const [MAP_TILES_ZOOM, TRAIL_TILES_ZOOM, PHOTO_TILES_ZOOM] = [14, 14, 13];
/** Finest zoom at which trails are asked for. Their server is slow to answer, and these already hold the lines of the finest tiles to within about a meter. */
export const TRAIL_SOURCE_ZOOM = 13;
/** The only zoom of the tiles of hikes, about 7 km wide in the Alps, and how many the page keeps. */
export const [HIKE_TILES_ZOOM, HIKE_TILES_KEPT] = [12, 256];
export const TRAIL_TILES = "https://tiles.openstreetmap.us/vector/trails/{z}/{x}/{y}.mvt";
export const RELIEF_TILES = "https://tiles.mapterhorn.com/{z}/{x}/{y}.webp";
/** Marked hikes, by a volunteer service. */
export const HIKES = "https://hiking.waymarkedtrails.org/api/v1";
export const PHOTO_TILES = "https://tiles.mapterhorn.com/imagery/{z}/{x}/{y}.webp";
/** Glyphs and icons of the map. */
export const MAP_FONTS = "https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf";
export const MAP_ICONS = "https://tiles.openfreemap.org/sprites/ofm_f384/ofm";
export const PLACES = "https://nominatim.openstreetmap.org/search";
export const FORECASTS = "https://api.open-meteo.com/v1/forecast";

/** The servers of the map, each with a single kind of data. */
export const SERVERS = { map: new URL(MAP_TILES).origin, trails: new URL(TRAIL_TILES).origin, relief: new URL(RELIEF_TILES).origin, hikes: new URL(HIKES).origin };

/** All the servers that the app asks. The site allows no other. */
export const ASKED = [...Object.values(SERVERS), new URL(PLACES).origin, new URL(FORECASTS).origin];
