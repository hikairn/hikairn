export const tileUrl = (tiles: string, z: number, x: number, y: number) =>
  tiles.replace("{z}", String(z)).replace("{x}", String(x)).replace("{y}", String(y));

/** Tiles that cover the whole world. Each need has a single source. */
export const MAP_TILES = "https://tiles.openfreemap.org/planet";
export const TRAIL_TILES = "https://tiles.openstreetmap.us/vector/trails/{z}/{x}/{y}.mvt";
export const RELIEF_TILES = "https://tiles.mapterhorn.com/{z}/{x}/{y}.webp";
/** Height of trees, about a pixel per metre, by Meta and the World Resources Institute. A copy that browsers may read. */
export const TREE_HEIGHTS = "https://data.source.coop/tge-labs/meta-chm-v2/chm/{quarters}.tif";
/** Satellite photos. Without `blankTile`, places with no finer photo would get a grey picture that says so. */
export const PHOTO_TILES = `https://ibasemaps-api.arcgis.com/arcgis/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}?blankTile=false&token=${import.meta.env.PUBLIC_ESRI_KEY}`;
