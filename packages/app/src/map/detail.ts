import type { CoveringTilesOptions, Map as MapLibre } from "maplibre-gl";

/** Zooms on screen up to the horizon when only the distance counts, and how many more tiles that may take. */
const EVEN = [6.5, 10] as const;
/** Side of a piece of relief, in pixels. Smaller pieces fit the view better, which takes less memory for the same detail. */
const PIECE = 512;

/**
 * MapLibre drops the detail of slanted ground, where mountains show their faces. Only the distance should count, for the photos and for the
 * pieces of relief that they are laid on, or far photos are shrunk before they are shown. To call each time the style changes.
 */
export function keepDetail(map: MapLibre) {
  for (const id of ["photos", "terrain"]) {
    const source = map.getSource(id);
    if (source && !source.calculateTileZoom) map.setSourceTileLodParams(...EVEN, id);
  }
  const pieces = map.terrain?.tileManager;
  if (!pieces || pieces.tileSize === PIECE) return;
  const usual = pieces.update.bind(pieces);
  pieces.tileSize = PIECE;
  Object.assign(map.painter.renderToTexture, { rttSize: PIECE * map.terrain.qualityFactor });

  // MapLibre has no setting for the pieces. This is its own choice of them, with the rule of their source.
  pieces.update = (camera, world, terrain) => {
    const [example] = Object.values(pieces._tiles);
    if (!example) return usual(camera, world, terrain);
    const Piece = example.constructor as new (id: typeof example.tileID, size: number) => typeof example;
    pieces.tileManager.update(camera, world, terrain);
    const options = { tileSize: PIECE, minzoom: pieces.minzoom, maxzoom: pieces.maxzoom, terrain, calculateTileZoom: pieces.getSource().calculateTileZoom };
    const before = pieces._tiles;
    pieces._tiles = {};
    let changed = false;
    for (const id of map.coveringTiles(options as CoveringTilesOptions)) {
      id.terrainRttPosMatrix32f = example.tileID.terrainRttPosMatrix32f;
      pieces._tiles[id.key] = before[id.key] ?? new Piece(id, PIECE);
      changed ||= !before[id.key];
      delete before[id.key];
    }
    for (const left of Object.values(before)) left.releaseRTT(map.painter);
    pieces._renderableTilesKeys = Object.keys(pieces._tiles);
    if (changed) pieces._lastTilesetChange = performance.now();
    return changed || Object.keys(before).length > 0;
  };
}
