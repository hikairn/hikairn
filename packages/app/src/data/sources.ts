export const tileUrl = (tiles: string, z: number, x: number, y: number) =>
  tiles.replace("{z}", String(z)).replace("{x}", String(x)).replace("{y}", String(y));

/** Tiles that cover the whole world. Each need has a single source. */
export const MAP_TILES = "https://tiles.openfreemap.org/planet";
export const TRAIL_TILES = "https://tiles.openstreetmap.us/vector/trails/{z}/{x}/{y}.mvt";
export const RELIEF_TILES = "https://tiles.mapterhorn.com/{z}/{x}/{y}.webp";
/** What covers the ground, 10 m per pixel, by the European Space Agency. The server draws a tile the first time that anyone asks for it. */
export const COVER_TILES = "https://papers.reearth.land/esa_worldcover_2021/{z}/{x}/{y}.webp";
/** Height of trees, about a pixel per metre, by Meta and the World Resources Institute. A copy that browsers may read. */
export const TREE_HEIGHTS = "https://data.source.coop/tge-labs/meta-chm-v2/chm/{quarters}.tif";
