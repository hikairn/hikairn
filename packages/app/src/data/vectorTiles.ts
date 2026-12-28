import { VectorTile } from "@mapbox/vector-tile";
import { PbfReader } from "pbf";
import { getJson, once } from "./fetch.ts";
import { MAP_TILES, tileUrl } from "./sources.ts";

/** Address of the tiles of the base map, which changes with each of its versions. */
export const mapTiles = once(async () => (await getJson<{ tiles: string[] }>(MAP_TILES)).tiles[0]);

/** Layers of a vector tile, none where it does not exist. */
export async function readLayers(tiles: string, z: number, x: number, y: number): Promise<VectorTile["layers"]> {
  const url = tileUrl(tiles, z, x, y);
  const response = await fetch(url);
  if (response.status === 404) return {};
  if (!response.ok) throw new Error(`${response.status} from ${url}`);
  return new VectorTile(new PbfReader(new Uint8Array(await response.arrayBuffer()))).layers;
}
