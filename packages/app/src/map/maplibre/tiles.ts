import { SPARE } from "@hikairn/engine/scene";
import type { Map as MapLibre } from "maplibre-gl";

type Manager = MapLibre["style"]["tileManagers"][string];

/** Zooms between a tile and the coarser one that stands in for it, itself with a coarser one, up to the whole planet. */
const COARSER = 3;

/**
 * Decides which tiles of MapLibre wait out of view: the same share as everywhere else, and coarser ones. MapLibre only has the finer ones when
 * the view widens, so the ground around them would stay bare.
 */
export function keepAround(map: MapLibre) {
  map.once("style.load", () => {
    const shared: Manager = Object.getPrototypeOf(Object.values(map.style.tileManagers)[0]);
    const usual = shared._retainLoadedChildren;
    // The usual size only looks at the screen from above, and is set just below.
    shared.updateCacheSize = () => {};
    shared._retainLoadedChildren = function (this: Manager, kept, missing) {
      const waiting = this._outOfViewCache;
      const inView = Object.values(kept);
      const coarser = new Map<string, (typeof inView)[number]>();
      for (const id of inView) {
        for (let zoom = id.overscaledZ - COARSER; zoom >= this._source.minzoom; zoom -= COARSER) {
          const above = id.scaledTo(zoom);
          coarser.set(above.key, above);
        }
      }
      for (const [key, id] of coarser) {
        if (kept[key]) continue;
        // Once there, it waits out of view, where MapLibre looks for what stands in. What came last leaves last.
        const tile = waiting.getAndRemove(id);
        if (tile) waiting.add(id, tile, tile.getExpiryTimeout());
        else if (!this.getTile(id)?.hasData()) {
          this._addTile(id);
          kept[key] = id;
        }
      }
      waiting.setMaxSize(coarser.size + Math.ceil(SPARE * inView.length));
      return usual.call(this, kept, missing);
    };
  });
}
