/** Tiles that cover the whole world. Each need has a single source. */
export const MAP_TILES = "https://tiles.openfreemap.org/planet";
export const TRAIL_TILES = "https://tiles.openstreetmap.us/vector/trails/{z}/{x}/{y}.mvt";
export const RELIEF_TILES = "https://tiles.mapterhorn.com/{z}/{x}/{y}.webp";
/** Satellite photo of the whole world, even in colour, 10 m per pixel. */
export const WORLD_PHOTOS = "https://tiles.mapterhorn.com/imagery/{z}/{x}/{y}.webp";
/** Photos close to the ground. Without `blankTile`, places with no finer photo would get a grey picture that says so. */
export const CLOSE_PHOTOS = `https://ibasemaps-api.arcgis.com/arcgis/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}?blankTile=false&token=${import.meta.env.PUBLIC_ESRI_KEY}`;
