import type { CoveringTilesOptions, Map as MapLibre, MapSourceDataEvent, MapStyleDataEvent } from "maplibre-gl";

/** Zooms on screen up to the horizon when only the distance counts, and how many more tiles that may take. */
const EVEN = [6.5, 10] as const;
/** Side of a piece of relief, in pixels. Smaller pieces fit the view better, which takes less memory for the same detail. */
const PIECE = 512;
/** Pictures of pieces of relief kept ready for those that come into view, 5 MB each. With 8, a fast turn stays as smooth as with 20. */
const SPARE = 8;
/** Pieces of relief taken in a picture when the zoom changes them all, and painted again in a picture once the map is still, at most. */
const TAKEN = 4;

type Id = ReturnType<MapLibre["coveringTiles"]>[number];
/** Tiles of each source that each piece was last painted from. */
type Painted = { _coordsAscending?: Record<string, Record<string, Id[]>> };

/** Keeps some pictures ready, as MapLibre frees them at rest and making them again stops the next movement. Returns what makes a missing one. */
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

/** Picks the pieces to take now and those that stay. Only a few are replaced at a time, together where they share ground, so no hole shows. */
function replace(fresh: Id[], before: Id[]) {
  const all = [...fresh, ...before];
  const places = Map.groupBy(all, (id) => all.find((other) => id.isChildOf(other)) ?? id);
  const [taken, kept]: Id[][] = [[], []];
  for (const [place, ids] of places) {
    const [olds, news] = [ids.filter((id) => before.includes(id)), ids.filter((id) => fresh.includes(id))];
    const covered = olds.reduce((sum, id) => sum + 4 ** (place.overscaledZ - id.overscaledZ), 0) === 1;
    if (news.length && covered && taken.length >= TAKEN) kept.push(...olds);
    else taken.push(...news);
  }
  return { taken, kept };
}

/** Stops MapLibre from painting all the ground again for each tile that comes in. Only a tile that changes once painted needs it. */
export function paintLittle(map: MapLibre) {
  map["_handleTerrainDataEvent"] = (event: MapStyleDataEvent | MapSourceDataEvent, relief: string) => {
    const { tileManager } = map.terrain;
    if (event.dataType === "style") return tileManager.releaseAllRTT();
    if (event.sourceId === relief) map.style.triggerSymbolPlacement();
    const id = event.tile?.tileID as Id | undefined;
    const painted = (map.painter.renderToTexture as Painted)._coordsAscending?.[event.sourceId] ?? {};
    if (id && Object.values(painted).some((tiles) => tiles.some(({ key }) => key === id.key))) tileManager.releaseRTT(id);
  };
}

/** Keeps the detail of slanted ground, which MapLibre drops. Only the distance counts here. To call each time the style changes. */
export function keepDetail(map: MapLibre) {
  const relief = map.getSource("terrain");
  if (relief && !relief.calculateTileZoom) map.setSourceTileLodParams(...EVEN, "terrain");
  const pieces = map.terrain?.tileManager;
  if (!pieces || pieces.tileSize === PIECE) return;
  const usual = pieces.update.bind(pieces);
  pieces.tileSize = PIECE;
  const rttSize = PIECE * map.terrain.qualityFactor;
  const painting = map.painter.renderToTexture;
  const prepare = painting.prepareForRender.bind(painting);
  Object.assign(painting, {
    rttSize,
    // One piece in a picture, as MapLibre does, is enough while the map moves.
    prepareForRender: (...[style, zoom, moving]: Parameters<typeof prepare>) => {
      prepare(style, zoom, moving);
      for (let more = 1; more < TAKEN && !moving && painting.needsFollowUpFrame; more++) prepare(style, zoom, moving);
    },
  });
  const makeSpare = keepSpares(map, rttSize);

  // MapLibre has no setting for the pieces. This is its own choice of them, with the rule of their source.
  pieces.update = (camera, world, terrain) => {
    const [example] = Object.values(pieces._tiles);
    if (!example) return usual(camera, world, terrain);
    const Piece = example.constructor as new (id: typeof example.tileID, size: number) => typeof example;
    const options = { tileSize: PIECE, minzoom: pieces.minzoom, maxzoom: pieces.maxzoom, terrain, calculateTileZoom: pieces.getSource().calculateTileZoom };
    if (!map.isMoving()) makeSpare();
    const before = pieces._tiles;
    const wanted = map.coveringTiles(options as CoveringTilesOptions);
    const keys = new Set(wanted.map(({ key }) => key));
    const [fresh, gone] = [wanted.filter(({ key }) => !before[key]), Object.values(before).map(({ tileID }) => tileID).filter(({ key }) => !keys.has(key))];
    if (!fresh.length && !gone.length) return false;
    const { taken, kept } = replace(fresh, gone);
    if (kept.length) map.triggerRepaint();
    pieces._tiles = {};
    for (const { key } of [...wanted.filter(({ key }) => before[key]), ...kept]) pieces._tiles[key] = before[key];
    for (const id of taken) {
      id.terrainRttPosMatrix32f = example.tileID.terrainRttPosMatrix32f;
      pieces._tiles[id.key] = new Piece(id, PIECE);
    }
    const left = gone.filter(({ key }) => !pieces._tiles[key]);
    for (const { key } of left) before[key].releaseRTT(map.painter);
    pieces._renderableTilesKeys = Object.keys(pieces._tiles);
    if (taken.length) pieces._lastTilesetChange = performance.now();
    return taken.length + left.length > 0;
  };
}
