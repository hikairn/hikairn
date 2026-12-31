import { VectorTile, type VectorTileFeature, type VectorTileLayer } from "@mapbox/vector-tile";
import { PbfReader } from "pbf";
import { find, getJson } from "./fetch.ts";
import { once } from "./memory.ts";
import { MAP_TILES, tileUrl } from "./sources.ts";

/** Address of the tiles of the base map, which changes with each of its versions. */
export const mapTiles = once(async () => (await getJson<{ tiles: string[] }>(MAP_TILES)).tiles[0]);

/** Kinds of shapes in a tile, by the numbers of their format. */
export const [LINE, AREA] = [2, 3];

/** Layers of a vector tile, none where it does not exist. */
export const readLayers = once(
  async (tiles: string, z: number, x: number, y: number): Promise<VectorTile["layers"]> => {
    const response = await find(tileUrl(tiles, z, x, y));
    if (!response) return {};
    return new VectorTile(new PbfReader(new Uint8Array(await response.arrayBuffer()))).layers;
  },
);

/** The shapes of a kind that a layer holds, if the tile has this layer. */
export const featuresOf = (layer: VectorTileLayer | undefined, kind: number): VectorTileFeature[] =>
  Array.from({ length: layer?.length ?? 0 }, (_, i) => layer!.feature(i)).filter(
    ({ type }) => type === kind,
  );
