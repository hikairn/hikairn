import { clamp, cornerFrom, isIn, LAST_LATITUDE, mixFour, type Place } from "@hikairn/engine";
import { LngLat, type Map as MapLibre } from "maplibre-gl";
import { GRID, type Placed } from "./Pieces.ts";

/** Zoom at which a tile is as good as a point. */
const DEEP = 24;
/** Squares across a tile of the ground. */
export const SQUARES = 64;

export type Terrain = MapLibre["terrain"];
type TileId = Parameters<Terrain["getTerrainData"]>[0];

export const placeOf = ({ canonical: { z, x, y }, wrap }: TileId): Place => ({
  zoom: z,
  x: x + wrap * 2 ** z,
  y,
});

/** What the scene knows of the ground. */
export interface Known {
  /** Whether the ground shows. */
  readonly ready: boolean;
  /** The tiles that it draws. */
  readonly tiles: Place[];
  /** Lowest and highest ground in view, in meters. */
  readonly range: readonly [low: number, high: number];
  /** The finest piece that is there under a tile. */
  under(tile: Place): Placed | undefined;
  /** Whether a finer one is on its way. */
  awaits(tile: Place): boolean;
}

/** The tile that stands for a point of the world, which is 1 wide. */
const pointAt = ([x, y]: readonly [number, number]): Place => ({
  zoom: DEEP,
  x: Math.floor(x * 2 ** DEEP),
  y: Math.floor(y * 2 ** DEEP),
});

/** Height of a place of the world in a piece, from its corners. */
function heightIn({ corners, zoom, x, y }: Placed, place: readonly [number, number]) {
  const [across, down] = [place[0] * 2 ** zoom - x, place[1] * 2 ** zoom - y].map(
    (part) => part * GRID,
  );
  const [column, row] = [across, down].map((at) => clamp(Math.floor(at), 0, GRID - 1));
  const from = row * (GRID + 1) + column;
  return mixFour(
    corners[from],
    corners[from + 1],
    corners[from + GRID + 1],
    corners[from + GRID + 2],
    across - column,
    down - row,
  );
}

/**
 * Makes MapLibre read the relief of the scene for all that it works out: names, markers and the
 * camera. It would otherwise load its own, and where that one is missing or coarser, things would
 * stand above the ground that shows, or under it.
 */
export function giveRelief(terrain: Terrain, known: Known) {
  const { tileManager } = terrain;
  const drawnAt = (tile: Place) => known.tiles.find((ground) => isIn(tile, ground));
  const pieceAt = (place: readonly [number, number]) =>
    known.under(drawnAt(pointAt(place)) ?? pointAt(place));
  // For each tile that it asks about, one with heights that are those of the ground, as MapLibre
  // reads them.
  tileManager.getSourceTile = (id, search) => {
    const tile = placeOf(id);
    if (!search && (!known.under(tile) || known.awaits(tile))) return undefined;
    // MapLibre draws the tiles whose heights it can see. These must not depend on what is drawn, or
    // a tile could come and go forever.
    const own = known.under(tile);
    const [min, max] = own ? [own.low, own.high] : known.range;
    const [west, north, size] = cornerFrom([0, 0], tile);
    // Its places count from the middle of the first square. A tile wider than those of the ground
    // has several pieces.
    let piece: Placed | null | undefined;
    const sampleBilinear = (x: number, y: number) => {
      if (piece === undefined) {
        const ground = drawnAt(tile);
        piece = (ground && known.under(ground)) ?? null;
      }
      const place = [
        west + ((x + 0.5) / SQUARES) * size,
        north + ((y + 0.5) / SQUARES) * size,
      ] as const;
      const there = piece ?? pieceAt(place);
      return there ? heightIn(there, place) : 0;
    };
    return { tileID: id, dem: { dim: SQUARES, min, max, sampleBilinear } } as unknown as ReturnType<
      typeof tileManager.getSourceTile
    >;
  };
  // Before the ground shows, all of it is on its way. The camera would otherwise settle at the
  // level of the sea.
  tileManager.isStillWaitingForDEM = (id) =>
    known.under(placeOf(id)) ? known.awaits(placeOf(id)) : !known.ready;
  // To the poles, the ground goes on as it is where flat maps end. MapLibre would take it for the sea.
  const usual = terrain.getElevationForLngLat.bind(terrain);
  terrain.getElevationForLngLat = ({ lng, lat }, zoom) =>
    usual(new LngLat(lng, clamp(lat, -LAST_LATITUDE, LAST_LATITUDE)), zoom);
}

/** Whether a finer relief is on its way at a place of the world, which is 1 wide. */
export function awaitsRelief({ terrain }: MapLibre, place: readonly [number, number]) {
  const { zoom: z, x, y } = pointAt(place);
  return !!terrain?.tileManager.isStillWaitingForDEM({ canonical: { z, x, y }, wrap: 0 } as TileId);
}

/** To call when the pieces under the view have changed, and when some have been `received`. */
export function tellRelief(map: MapLibre, received: boolean) {
  const { terrain } = map;
  if (!terrain) return;
  terrain.resetElevationCache();
  if (!received) return;
  // At once, or the camera would find itself in a ground that it has not heard of, and move out of
  // it.
  terrain.tileManager["_store"].setState((state: { terrain: { demRevision: number } }) => ({
    terrain: { demRevision: state.terrain.demRevision + 1 },
  }));
  map.style.triggerSymbolPlacement();
}
