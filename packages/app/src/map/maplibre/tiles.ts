import type { Map as MapLibre } from "maplibre-gl";

type Manager = MapLibre["style"]["tileManagers"][string];

/** Zooms between a tile and the coarser one that stands in for it, itself with a coarser one, up to the whole planet. */
const COARSER = 3;

/** Keeps coarser tiles at hand. MapLibre only has the finer ones when the view widens, so the ground around them would stay bare. */
export function keepCoarser(map: MapLibre) {
  map.once("style.load", () => {
    const shared: Manager = Object.getPrototypeOf(Object.values(map.style.tileManagers)[0]);
    const usual = shared._retainLoadedChildren;
    shared._retainLoadedChildren = function (this: Manager, kept, missing) {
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
