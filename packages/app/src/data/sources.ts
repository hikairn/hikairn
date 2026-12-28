/** Tiles that cover the whole world. Each need has a single source. */
export const MAP_TILES = "https://tiles.openfreemap.org/planet";
export const TRAIL_TILES = "https://tiles.openstreetmap.us/vector/trails/{z}/{x}/{y}.mvt";
export const RELIEF_TILES = "https://tiles.mapterhorn.com/{z}/{x}/{y}.webp";
/** Photos of the whole world. Without `blankTile`, places with no finer photo would get a grey picture that says so. */
export const ESRI_PHOTOS = `https://ibasemaps-api.arcgis.com/arcgis/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}?blankTile=false&token=${import.meta.env.PUBLIC_ESRI_KEY}`;
