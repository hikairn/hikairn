import { heldBy, type Place, squareOf } from "@hikairn/engine";

/** Finest zooms of the tiles that the app asks for. Any smaller place is a part of one. */
export const [MAP_TILES_ZOOM, PHOTO_TILES_ZOOM] = [14, 13];
/** Routes read both kinds of tiles by the same columns and rows. */
export const TRAIL_TILES_ZOOM = MAP_TILES_ZOOM;
/**
 * Finest zoom at which trails are asked for. Their server is slow to answer, and these already hold
 * the lines of the finest tiles to within about a meter.
 */
export const TRAIL_SOURCE_ZOOM = 13;
/** The only zoom of the tiles of hikes, about 7 km wide in the Alps. */
export const HIKE_TILES_ZOOM = 12;
/** Tiles of hikes that cover a tile. */
export function hikeTilesOf(tile: Place): Place[] {
  const { zoom, x, y } = heldBy(tile, HIKE_TILES_ZOOM);
  const across = 2 ** (HIKE_TILES_ZOOM - zoom);
  return squareOf(x * across, y * across, across).map(([x, y]) => ({
    zoom: HIKE_TILES_ZOOM,
    x,
    y,
  }));
}

/**
 * Zoom from which the map shows what is worked out for hikers: trails, hikes and the phone
 * reception.
 */
export const FIRST_ZOOM = 10.5;
/** Zoom of the widest tiles of trails. */
export const WIDEST_ZOOM = Math.ceil(FIRST_ZOOM);
/** Zoom from which the map shows places that serve hikers, and webcams. */
export const PLACES_ZOOM = 12;
/**
 * Zoom from which the map shows parks, then that of the tiles they are read from. They are gone at
 * `FIRST_ZOOM`, for the ground to be clear under what is worked out for hikers.
 */
export const [PARKS_ZOOM, PARK_TILES_ZOOM] = [6, 7];
/** Coarsest zoom for which the lines of the user are laid out. */
export const OWN_ZOOM = 10;
