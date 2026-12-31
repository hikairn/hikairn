import { fillIn } from "@hikairn/engine";

export const tileUrl = (tiles: string, z: number, x: number, y: number) => fillIn(tiles, { z, x, y });

/** Tiles that cover the whole world. Each need has a single source. */
export const MAP_TILES = "https://tiles.openfreemap.org/planet";
/** Where these tiles have the national parks: their layer, then their class in it. */
export const [PARK_LAYER, PARK_CLASS] = ["park", "national_park"];
export const TRAIL_TILES = "https://tiles.openstreetmap.us/vector/trails/{z}/{x}/{y}.mvt";
export const RELIEF_TILES = "https://tiles.mapterhorn.com/{z}/{x}/{y}.webp";
/** Marked hikes, by a volunteer service. */
export const HIKES = "https://hiking.waymarkedtrails.org/api/v1";
/** Most requests to it at the same time, to stay light. */
export const HIKES_AT_ONCE = 6;
export const PHOTO_TILES = "https://tiles.mapterhorn.com/imagery/{z}/{x}/{y}.webp";
/** Glyphs and icons of the map. */
export const MAP_FONTS = "https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf";
export const MAP_ICONS = "https://tiles.openfreemap.org/sprites/ofm_f384/ofm";
/** Points of all the webcams of the world, in one file of the site. */
export const WEBCAMS = "/webcams.json";
export const PLACES = "https://photon.komoot.io/api";
export const FORECASTS = "https://api.open-meteo.com/v1/forecast";

/** The servers of the map, each with a single kind of data. */
export const SERVERS = { map: new URL(MAP_TILES).origin, trails: new URL(TRAIL_TILES).origin, relief: new URL(RELIEF_TILES).origin, hikes: new URL(HIKES).origin };

/** All the servers that the app asks. The site allows no other. */
export const ASKED = [...Object.values(SERVERS), new URL(PLACES).origin, new URL(FORECASTS).origin];
