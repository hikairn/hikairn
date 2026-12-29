import type { Map as MapLibre } from "maplibre-gl";

type Manager = MapLibre["style"]["tileManagers"][string];
type TileId = Parameters<Manager["_getLoadedDescendentIDs"]>[0];

/** Time for which a tile must stay in view during a movement before it is asked for, in milliseconds. */
const LASTING = 100;
/** Tiles kept out of view for each one in view: as much again on each side, to turn there and back. */
const KEPT = 2;
/** Zooms between a tile and the coarser one that stands in for it, itself with a coarser one, up to the whole planet. */
const COARSER = 3;

/**
 * While a tile is loading, MapLibre shows the finer ones that are already there. It looks through all its tiles for each one that is missing,
 * and a view up to the horizon misses hundreds as it turns, which took a third of the time of a picture. Here all of them are sorted once.
 * It also only has the finer ones when the view widens, so the ground around them stayed bare. Here coarser ones are always at hand.
 */
export function chooseTiles(map: MapLibre) {
  map.once("style.load", () => {
    const [example] = Object.values(map.style.tileManagers);
    const shared: Manager = Object.getPrototypeOf(example);
    const { maxOverzooming } = example.constructor as unknown as { maxOverzooming: number };
    const load = shared._loadTile;
    // A view that turns fast crosses thousands of tiles, which would all be asked for, then given up before they come.
    shared._loadTile = async function (this: Manager, tile, ...rest) {
      if (tile.state === "loading" && map.isMoving()) await new Promise((resolve) => setTimeout(resolve, LASTING));
      if (!tile.aborted) await load.call(this, tile, ...rest);
    };
    // MapLibre counts the tiles that would cover the screen from above, and a view up to the horizon has several times as many.
    shared.updateCacheSize = function (this: Manager) {
      this._outOfViewCache.setMaxSize(KEPT * this._inViewTiles.getAllTiles().length);
    };
    const usual = shared._retainLoadedChildren;
    shared._retainLoadedChildren = function (this: Manager, kept, missing) {
      const finer = new Map<string, TileId[]>([...missing].map((id) => [id.key, []]));
      const levels = new Set([...missing].map((id) => id.overscaledZ));
      const worlds = new Set([...missing].map((id) => id.wrap));
      const sort = (id: TileId) => {
        for (const level of levels) if (level < id.overscaledZ && id.overscaledZ <= level + maxOverzooming) finer.get(id.calculateScaledKey(level, true))?.push(id);
      };
      if (missing.size) {
        for (const tile of this._inViewTiles.getAllTiles()) if (tile.hasData()) sort(tile.tileID);
        for (const [{ value: tile }] of Object.values(this._outOfViewCache.data)) {
          if (!tile.hasData()) continue;
          // What is out of view serves every copy of the world.
          for (const world of worlds) {
            const id = tile.tileID.unwrapTo(world);
            if (!this._inViewTiles.getTileById(id.key)) sort(id);
          }
        }
      }
      this._getLoadedDescendentIDs = ({ key }) => finer.get(key) ?? [];
      for (const id of Object.values(kept)) {
        for (let zoom = id.overscaledZ - COARSER; zoom >= this._source.minzoom; zoom -= COARSER) {
          const coarser = id.scaledTo(zoom);
          // Once there, it waits out of view, where MapLibre looks for what stands in.
          if (kept[coarser.key] || this._outOfViewCache.has(coarser) || this.getTile(coarser)?.hasData()) break;
          this._addTile(coarser);
          kept[coarser.key] = coarser;
        }
      }
      return usual.call(this, kept, missing);
    };
  });
}