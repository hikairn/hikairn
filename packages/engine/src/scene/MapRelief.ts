import { mix, type Place } from "@hikairn/engine";
import type { Map as MapLibre } from "maplibre-gl";
import type { Placed } from "./Pieces.ts";

/** Zoom at which a tile is as good as a point. */
const DEEP = 24;
/** Squares across a piece, between the heights that are kept of it. */
export const GRID = 256;
/** Squares across a tile of the ground. */
export const SQUARES = 64;

export type Terrain = MapLibre["terrain"];
type TileId = Parameters<Terrain["getTerrainData"]>[0];

export const placeOf = ({ canonical: { z, x, y }, wrap }: TileId): Place => ({ zoom: z, x: x + wrap * 2 ** z, y });

/** Whether a tile is a part of another one, or the same. */
export const isIn = ({ zoom, x, y }: Place, wide: Place) =>
  zoom >= wide.zoom && Math.floor(x / 2 ** (zoom - wide.zoom)) === wide.x && Math.floor(y / 2 ** (zoom - wide.zoom)) === wide.y;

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

/** Height in a piece, from its corners, where the piece is 1 wide. */
function heightIn({ corners }: Placed, x: number, y: number) {
  const [column, row] = [x, y].map((at) => Math.min(Math.max(Math.floor(at * GRID), 0), GRID - 1));
  const from = row * (GRID + 1) + column;
  const [across, down] = [x * GRID - column, y * GRID - row];
  return mix(mix(corners[from], corners[from + 1], across), mix(corners[from + GRID + 1], corners[from + GRID + 2], across), down);
}

/**
 * Makes MapLibre read the relief of the scene for all that it works out: names, markers and the camera. It would otherwise load its own, and
 * where that one is missing or coarser, things would stand above the ground that shows, or under it.
 */
export function giveRelief({ tileManager }: Terrain, known: Known) {
  const drawnAt = (tile: Place) => known.tiles.find((ground) => isIn(tile, ground));
  /** Height of a place of a tile, where the tile is 1 wide. */
  const heightAt = ({ zoom, x, y }: Place, across: number, down: number) => {
    const scale = 2 ** (DEEP - zoom);
    const point = { zoom: DEEP, x: Math.floor((x + across) * scale), y: Math.floor((y + down) * scale) };
    const piece = known.under(drawnAt(point) ?? point);
    if (!piece) return 0;
    const [column, row] = [x + across, y + down].map((at) => at * 2 ** (piece.zoom - zoom));
    return heightIn(piece, column - piece.x, row - piece.y);
  };
  // For each tile that it asks about, one with heights that are those of the ground, as MapLibre reads them.
  tileManager.getSourceTile = (id, search) => {
    const tile = placeOf(id);
    if (!search && (!known.under(tile) || known.awaits(tile))) return undefined;
    const ground = drawnAt(tile);
    const piece = ground && known.under(ground);
    const [min, max] = piece ? [piece.low, piece.high] : known.range;
    // Its places count from the middle of the first square.
    const sampleBilinear = (x: number, y: number) => heightAt(tile, (x + 0.5) / SQUARES, (y + 0.5) / SQUARES);
    return { tileID: id, dem: { dim: SQUARES, min, max, sampleBilinear } } as unknown as ReturnType<typeof tileManager.getSourceTile>;
  };
  // Before the ground shows, all of it is on its way. The camera would otherwise settle at the level of the sea.
  tileManager.isStillWaitingForDEM = (id) => (known.under(placeOf(id)) ? known.awaits(placeOf(id)) : !known.ready);
}

/** Whether a finer relief is on its way at a place of the world, which is 1 wide. */
export function awaitsRelief({ terrain }: MapLibre, [x, y]: readonly [number, number]) {
  const canonical = { z: DEEP, x: Math.floor(x * 2 ** DEEP), y: Math.floor(y * 2 ** DEEP) };
  return !!terrain?.tileManager.isStillWaitingForDEM({ canonical, wrap: 0 } as TileId);
}

/** To call when the pieces under the view have changed, and when some have been `received`. */
export function tellRelief(map: MapLibre, received: boolean) {
  const { terrain } = map;
  if (!terrain) return;
  terrain.resetElevationCache();
  if (!received) return;
  // At once, or the camera would find itself in a ground that it has not heard of, and move out of it.
  terrain.tileManager["_store"].setState((state: { terrain: { demRevision: number } }) => ({ terrain: { demRevision: state.terrain.demRevision + 1 } }));
  map.style.triggerSymbolPlacement();
}
