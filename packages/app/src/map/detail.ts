import type { CoveringTilesOptions, Map as MapLibre } from "maplibre-gl";

/** Zooms on screen up to the horizon when only the distance counts, and how many more tiles that may take. */
const EVEN = [6.5, 10] as const;
/** Side of a piece of relief, in pixels. Smaller pieces fit the view better, which takes less memory for the same detail. */
const PIECE = 512;
/** Pictures of pieces of relief kept ready for those that come into view: about as many as a fast movement takes at once, for 110 MB. */
const SPARE = 20;

/**
 * MapLibre frees at rest the pictures that no piece of relief holds, then makes them again at the next movement, all at once. Each one takes
 * the graphics card a few milliseconds, which stopped the map for a tenth of a second. Some stay ready instead. This gives what makes one more
 * when some are missing, to call at each picture.
 */
function keepSpares(map: MapLibre, size: number) {
  const { painter } = map;
  const pool = painter._rttObjectRecyclePool;
  painter.clearRTTPool = () => {
    for (const { texture } of pool.splice(SPARE)) texture.destroy();
  };
  return () => {
    if (pool.length >= SPARE) return;
    const others = pool.splice(0);
    const spare = painter.acquireRTT(size);
    // The card only gives it room once something is drawn there.
    painter.bindRTT(spare);
    painter.context.gl.clearBufferfv(painter.context.gl.COLOR, 0, [0, 0, 0, 0]);
    spare.texture.generateMipmap();
    pool.push(...others, spare);
    map.triggerRepaint();
  };
}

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
  const rttSize = PIECE * map.terrain.qualityFactor;
  Object.assign(map.painter.renderToTexture, { rttSize });
  const makeSpare = keepSpares(map, rttSize);

  // MapLibre has no setting for the pieces. This is its own choice of them, with the rule of their source.
  pieces.update = (camera, world, terrain) => {
    const [example] = Object.values(pieces._tiles);
    if (!example) return usual(camera, world, terrain);
    const Piece = example.constructor as new (id: typeof example.tileID, size: number) => typeof example;
    const options = { tileSize: PIECE, minzoom: pieces.minzoom, maxzoom: pieces.maxzoom, terrain, calculateTileZoom: pieces.getSource().calculateTileZoom };
    makeSpare();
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
