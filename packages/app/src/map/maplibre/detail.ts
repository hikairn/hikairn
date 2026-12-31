import { TILE_SIZE } from "@hikairn/engine";
import type {
  CoveringTilesOptions,
  Map as MapLibre,
  MapSourceDataEvent,
  MapStyleDataEvent,
  Tile,
} from "maplibre-gl";

/**
 * Zooms on screen up to the horizon when only the distance counts, and how many more tiles that may
 * take.
 */
const EVEN = [6.5, 10] as const;
/**
 * Side of a piece of relief, in pixels. Smaller pieces fit the view better, which takes less memory
 * for the same detail.
 */
const PIECE = TILE_SIZE;

/**
 * Stops MapLibre from painting the ground again for tiles that are not painted on it, as those of
 * the contour lines.
 */
export function paintLittle(map: MapLibre) {
  const usual = map["_handleTerrainDataEvent"].bind(map);
  map["_handleTerrainDataEvent"] = (
    event: MapStyleDataEvent | MapSourceDataEvent,
    relief: string,
  ) => {
    const { _coordsAscending: painted = {} } = map.painter.renderToTexture as {
      _coordsAscending?: object;
    };
    if (event.dataType === "style" || event.sourceId in painted) usual(event, relief);
  };
}

type Program = Parameters<MapLibre["painter"]["programCache"]["getProgram"]>[0];
/** What MapLibre keeps of the names of a tile, with room for their icons even when they have none. */
type Names = Tile["buckets"][string] & {
  icon: { programConfigurations: { get(layer: string): Program["programConfiguration"] } };
};

/**
 * Prepares how icons are drawn along with the first names, while the logo still shows. MapLibre
 * waits for the first icon in view, then stops the page for about a seventh of a second on a phone,
 * in the middle of a movement.
 */
export function prepareIcons(map: MapLibre) {
  const { programCache } = map.painter;
  const usual = programCache.getProgram.bind(programCache);
  programCache.getProgram = (variant) => {
    if (variant.name === "symbolSDF") {
      const tiles = Object.values(map.style.tileManagers).flatMap((manager) =>
        manager.getRenderableIds().map((id) => manager.getTileByID(id)),
      );
      const names = tiles
        .flatMap((tile) => Object.values(tile?.buckets ?? {}))
        .find((bucket): bucket is Names => "icon" in bucket);
      if (names) {
        programCache.getProgram = usual;
        usual({
          ...variant,
          name: "symbolIcon",
          programConfiguration: names.icon.programConfigurations.get(names.layerIds[0]),
        });
      }
    }
    return usual(variant);
  };
}

/**
 * Leaves the shapes of the map whole. MapLibre cuts them up to bend them around the Earth, but the
 * scene does that: here they are painted flat.
 */
export function keepWhole(map: MapLibre) {
  map.on("projectiontransition", () => {
    const projection = map.style.projection!;
    const usual = projection.subdivisionGranularity;
    const [Setting, Rule] = [usual, usual.fill].map((one) => one.constructor) as [
      new (rules: object) => typeof usual,
      new (first: number, least: number) => typeof usual.fill,
    ];
    const never = new Rule(0, 0);
    Object.defineProperty(projection, "subdivisionGranularity", {
      value: new Setting({ ...usual, fill: never, line: never }),
    });
  });
}

/**
 * Keeps the detail of slanted ground, which MapLibre drops. Only the distance counts here. To call
 * each time the style changes.
 */
export function keepDetail(map: MapLibre) {
  const relief = map.getSource("terrain");
  if (relief && !relief.calculateTileZoom) map.setSourceTileLodParams(...EVEN, "terrain");
  const pieces = map.terrain?.tileManager;
  if (!pieces || pieces.tileSize === PIECE) return;
  const usual = pieces.update.bind(pieces);
  pieces.tileSize = PIECE;
  // The scene gives the relief, so MapLibre loads none and has none to wait for. Otherwise it would
  // never rest, and place all names again at each picture.
  Object.assign(pieces.tileManager, { update: () => {}, loaded: () => true });
  Object.assign(map.painter.renderToTexture, { rttSize: PIECE * map.terrain.qualityFactor });

  // MapLibre has no setting for the pieces. This is its own choice of them, with the rule of their
  // source.
  pieces.update = (camera, world, terrain) => {
    const [example] = Object.values(pieces._tiles);
    if (!example) return usual(camera, world, terrain);
    const Piece = example.constructor as new (
      id: typeof example.tileID,
      size: number,
    ) => typeof example;
    const options = {
      tileSize: PIECE,
      minzoom: pieces.minzoom,
      maxzoom: pieces.maxzoom,
      terrain,
      calculateTileZoom: pieces.getSource().calculateTileZoom,
    };
    const before = pieces._tiles;
    const wanted = map.coveringTiles(options as CoveringTilesOptions);
    const fresh = wanted.filter(({ key }) => !before[key]);
    pieces._tiles = Object.fromEntries(
      wanted.map((id) => [id.key, before[id.key] ?? new Piece(id, PIECE)]),
    );
    for (const id of fresh) id.terrainRttPosMatrix32f = example.tileID.terrainRttPosMatrix32f;
    const gone = Object.keys(before).filter((key) => !pieces._tiles[key]);
    for (const key of gone) before[key].releaseRTT(map.painter);
    pieces._renderableTilesKeys = Object.keys(pieces._tiles);
    if (fresh.length) pieces._lastTilesetChange = performance.now();
    return fresh.length + gone.length > 0;
  };
}
