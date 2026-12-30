import { SPARE } from "@hikairn/engine/scene";
import type { Map as MapLibre, OverscaledTileID as TileID } from "maplibre-gl";

type Manager = MapLibre["style"]["tileManagers"][string];

/** Zooms between a tile and the coarser one that stands in for it, itself with a coarser one, up to the whole planet. */
const COARSER = 3;

/** All that can stand in for some tiles. */
function coarserThan(ids: TileID[], minzoom: number) {
  const coarser = new Map<string, TileID>();
  for (const id of ids) {
    for (let zoom = id.overscaledZ - COARSER; zoom >= minzoom; zoom -= COARSER) {
      const above = id.scaledTo(zoom);
      coarser.set(above.key, above);
    }
  }
  return coarser;
}

/**
 * Decides which tiles of MapLibre wait out of view: the same share as everywhere else, and coarser ones. MapLibre only has the finer ones when
 * the view widens, so the ground around them would stay bare.
 */
export function keepAround(map: MapLibre) {
  map.once("style.load", () => {
    const shared: Manager = Object.getPrototypeOf(Object.values(map.style.tileManagers)[0]);
    const usual = shared._retainLoadedChildren;
    const known = new WeakMap<Manager, { view: string; coarser: Map<string, TileID> }>();
    // The usual size only looks at the screen from above, and is set just below.
    shared.updateCacheSize = () => {};
    shared._retainLoadedChildren = function (this: Manager, kept, missing) {
      const waiting = this._outOfViewCache;
      const view = Object.keys(kept).join();
      let { coarser } = known.get(this) ?? {};
      // This runs at every picture, and most of them show the same tiles.
      if (!coarser || known.get(this)!.view !== view) {
        coarser = coarserThan(Object.values(kept), this._source.minzoom);
        known.set(this, { view, coarser });
        waiting.setMaxSize(coarser.size + Math.ceil(SPARE * Object.keys(kept).length));
        // What came last leaves last.
        for (const id of coarser.values()) {
          const tile = waiting.getAndRemove(id);
          if (tile) waiting.add(id, tile, tile.getExpiryTimeout());
        }
      }
      for (const [key, id] of coarser) {
        // Once there, it waits out of view, where MapLibre looks for what stands in.
        if (kept[key] || waiting.has(id) || this.getTile(id)?.hasData()) continue;
        this._addTile(id);
        kept[key] = id;
      }
      return usual.call(this, kept, missing);
    };
  });
}
