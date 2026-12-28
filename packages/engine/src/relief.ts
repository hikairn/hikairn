import type { LonLat } from "./track.ts";

export const TILE_SIZE = 512;
/** Mean radius, in metres. The map places heights with it, so anything else would sink into the ground or float over it. */
export const EARTH_RADIUS = 6_371_008.8;
export const EARTH_CIRCUMFERENCE = 2 * Math.PI * EARTH_RADIUS;

/** Zoom fine enough to judge exposure, about 3 m per pixel in the Alps. */
const FINE = 14;
/** Zoom that exists for the whole world, about 14 m per pixel in the Alps. */
export const WORLD_ZOOM = 12;

/** Returns the elevations of a tile, row by row, or `null` when the tile does not exist. */
export type TileLoader = (z: number, x: number, y: number) => Promise<Float32Array | null>;

export function toTile([lon, lat]: LonLat, zoom: number): [x: number, y: number] {
  const scale = 2 ** zoom;
  const y = Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI;
  return [((lon + 180) / 360) * scale, ((1 - y) / 2) * scale];
}

export const fromTile = ([x, y]: readonly [x: number, y: number], zoom: number): LonLat =>
  [(x / 2 ** zoom - 0.5) * 360, (Math.atan(Math.sinh((0.5 - y / 2 ** zoom) * 2 * Math.PI)) * 180) / Math.PI];

/** Decodes the red, green and blue bytes of a Terrarium tile. */
export function decodeTerrarium(pixels: ArrayLike<number>, channels: number): Float32Array {
  const elevations = new Float32Array(pixels.length / channels);
  for (let i = 0, p = 0; i < elevations.length; i++, p += channels) {
    elevations[i] = pixels[p] * 256 + pixels[p + 1] + pixels[p + 2] / 256 - 32768;
  }
  return elevations;
}

interface Position {
  zoom: number;
  x: number;
  y: number;
  data: Float32Array;
}

/** Elevation lookups that become synchronous once the tiles around a line are loaded. */
export class Relief {
  private requests = new Map<string, Promise<void>>();
  private tiles = new Map<string, Float32Array>();
  private load: TileLoader;
  /** Zooms to read, finest first. */
  private zooms: number[];

  constructor(load: TileLoader, zooms = [FINE, 13, WORLD_ZOOM]) {
    this.load = load;
    this.zooms = zooms;
  }

  /** Loads the finest tiles within `margin` metres of the points. */
  async prepare(points: Iterable<LonLat>, margin = 0) {
    const wanted = new Map<string, [x: number, y: number]>();
    for (const [lon, lat] of points) {
      const dLat = (margin / EARTH_CIRCUMFERENCE) * 360;
      const dLon = dLat / Math.cos((lat * Math.PI) / 180);
      const [west, north] = toTile([lon - dLon, lat + dLat], this.zooms[0]);
      const [east, south] = toTile([lon + dLon, lat - dLat], this.zooms[0]);
      for (let x = Math.floor(west); x <= east; x++) {
        for (let y = Math.floor(north); y <= south; y++) wanted.set(`${x}/${y}`, [x, y]);
      }
    }
    await Promise.all([...wanted.values()].map(([x, y]) => this.fetchFinest(x, y)));
  }

  private async fetchFinest(x: number, y: number) {
    for (const zoom of this.zooms) {
      const shift = this.zooms[0] - zoom;
      const [tileX, tileY] = [x >> shift, y >> shift];
      const key = `${zoom}/${tileX}/${tileY}`;
      let request = this.requests.get(key);
      if (!request) {
        request = this.load(zoom, tileX, tileY).then((tile) => {
          if (tile) this.tiles.set(key, tile);
        });
        request.catch(() => this.requests.delete(key));
        this.requests.set(key, request);
      }
      await request;
      if (this.tiles.has(key)) return;
    }
  }

  /** Whether the relief is fine enough here to judge exposure. */
  isFine(point: LonLat): boolean {
    return this.find(point)?.zoom === FINE;
  }

  /** Elevation in metres, interpolated between pixels. Tiles of open sea do not exist, so nothing means sea level. */
  elevation(point: LonLat): number {
    const position = this.find(point);
    if (!position) return 0;
    const px = position.x * TILE_SIZE - 0.5;
    const py = position.y * TILE_SIZE - 0.5;
    const left = Math.floor(px);
    const top = Math.floor(py);
    const mix = (a: number, b: number, t: number) => a + (b - a) * t;
    const row = (y: number) => mix(this.pixel(position, left, y), this.pixel(position, left + 1, y), px - left);
    return mix(row(top), row(top + 1), py - top);
  }

  private find(point: LonLat): Position | undefined {
    for (const zoom of this.zooms) {
      const [x, y] = toTile(point, zoom);
      const data = this.tiles.get(`${zoom}/${Math.floor(x)}/${Math.floor(y)}`);
      if (data) return { zoom, x, y, data };
    }
  }

  /** Reads a pixel by its position in the whole zoom level. Past a missing neighbour, the edge is repeated. */
  private pixel({ zoom, x: tileX, y: tileY, data }: Position, x: number, y: number): number {
    const column = Math.floor(x / TILE_SIZE);
    const row = Math.floor(y / TILE_SIZE);
    const inside = column === Math.floor(tileX) && row === Math.floor(tileY);
    const tile = inside ? data : this.tiles.get(`${zoom}/${column}/${row}`);
    if (tile) return tile[(y - row * TILE_SIZE) * TILE_SIZE + x - column * TILE_SIZE];
    const clamp = (value: number, start: number) => Math.min(Math.max(value - start * TILE_SIZE, 0), TILE_SIZE - 1);
    return data[clamp(y, Math.floor(tileY)) * TILE_SIZE + clamp(x, Math.floor(tileX))];
  }
}
