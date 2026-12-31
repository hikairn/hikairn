import { pause } from "@hikairn/engine";
import type {
  ErrorEvent,
  GeoJSONSource,
  Map as MapLibre,
  RasterTileSource,
  Tile,
  VectorTileSource,
} from "maplibre-gl";

type Manager = MapLibre["style"]["tileManagers"][string];

/**
 * Zooms between a tile and the coarser one that stands in for it, itself with a coarser one, up to
 * the whole planet.
 */
const COARSER = 3;

/**
 * Keeps coarser tiles at hand. MapLibre only has the finer ones when the view widens, so the ground
 * around them would stay bare. They can be ten times as heavy, so they only come once the view is
 * whole.
 */
export function keepCoarser(map: MapLibre) {
  map.once("style.load", () => {
    const shared: Manager = Object.getPrototypeOf(Object.values(map.style.tileManagers)[0]);
    const usual = shared._retainLoadedChildren;
    shared._retainLoadedChildren = function (this: Manager, kept, missing) {
      for (const id of missing.size ? [] : Object.values(kept)) {
        for (let zoom = id.overscaledZ - COARSER; zoom >= this._source.minzoom; zoom -= COARSER) {
          const coarser = id.scaledTo(zoom);
          // Once there, it waits out of view, where MapLibre looks for what stands in.
          if (
            kept[coarser.key] ||
            this._outOfViewCache.has(coarser) ||
            this.getTile(coarser)?.hasData()
          )
            break;
          this._addTile(coarser);
          kept[coarser.key] = coarser;
        }
      }
      return usual.call(this, kept, missing);
    };
  });
}

/**
 * Asks again for what failed, by the same rule as all that the app loads: tiles as long as they are
 * in view, and files as long as they are shown. MapLibre gives them up.
 */
export function askAgain(map: MapLibre) {
  const failures = new WeakMap<object, number>();
  map.on(
    "error",
    async ({ error, sourceId, tile }: ErrorEvent & { sourceId?: string; tile?: Tile }) => {
      console.error(error);
      const source =
        sourceId && map.getSource<VectorTileSource | RasterTileSource | GeoJSONSource>(sourceId);
      if (!source) return;
      const failed = tile ?? source;
      failures.set(failed, (failures.get(failed) ?? 0) + 1);
      await pause(failures.get(failed)!);
      const manager = map.style?.tileManagers[sourceId];
      if (manager?.getSource() !== source) return;
      if (!tile)
        return void (source.type === "geojson"
          ? source.setData(source.serialize().data)
          : source.load());
      if (manager.getTile(tile.tileID) !== tile || tile.state !== "errored") return;
      // MapLibre would otherwise wait for the request that failed.
      tile.actor = undefined!;
      manager._reloadTile(tile.tileID.key, "loading");
    },
  );
}
