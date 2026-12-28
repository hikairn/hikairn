import { toTile } from "@rando/engine";
import type { CustomRenderMethodInput, Map as MapLibre } from "maplibre-gl";
import * as twgl from "twgl.js";

/** Side of each picture of the heights, in pixels. */
const HEIGHTS_SIZE = 1024;
/** Sizes on the ground compared to the distance of the camera. The closest one is the most detailed. */
const REACHES = [1.2, 5, 20];

interface Area {
  west: number;
  north: number;
  size: number;
}

const insideShader = "bool inside(vec2 place) { return all(greaterThan(place, vec2(0.01))) && all(lessThan(place, vec2(0.99))); }";

/** Reads the heights around the camera. Positions are relative to the ground under it, the world being 1 wide. */
export const heightsShader = `
uniform highp sampler2D u_near;
uniform highp sampler2D u_middle;
uniform highp sampler2D u_far;
uniform vec3 u_areas[3];

float readHeight(highp sampler2D heights, vec2 place) {
  vec2 pixel = vec2(place.x, 1.0 - place.y) * float(textureSize(heights, 0).x) - 0.5;
  ivec2 corner = ivec2(floor(pixel));
  vec2 part = fract(pixel);
  float bottom = mix(texelFetch(heights, corner, 0).r, texelFetch(heights, corner + ivec2(1, 0), 0).r, part.x);
  float top = mix(texelFetch(heights, corner + ivec2(0, 1), 0).r, texelFetch(heights, corner + ivec2(1, 1), 0).r, part.x);
  return mix(bottom, top, part.y);
}

${insideShader}

float heightAt(vec2 world) {
  vec2 near = (world - u_areas[0].xy) / u_areas[0].z;
  if (inside(near)) return readHeight(u_near, near);
  vec2 middle = (world - u_areas[1].xy) / u_areas[1].z;
  if (inside(middle)) return readHeight(u_middle, middle);
  vec2 far = (world - u_areas[2].xy) / u_areas[2].z;
  return inside(far) ? readHeight(u_far, far) : 0.0;
}`;

/** Pictures of the relief exactly as the map shows it, for the layers that MapLibre does not draw itself. */
export class Heights {
  areas: Area[] = [];
  /** Changes with the pictures. */
  version = 0;
  private textures: WebGLTexture[] = [];
  private view = "";

  start(map: MapLibre, gl: WebGL2RenderingContext) {
    if (this.textures.length) return;
    gl.getExtension("EXT_color_buffer_float");
    this.textures = REACHES.map(() => twgl.createTexture(gl as unknown as WebGLRenderingContext, {
      width: HEIGHTS_SIZE, height: HEIGHTS_SIZE, internalFormat: gl.R32F, format: gl.RED, type: gl.FLOAT, minMag: gl.NEAREST, wrap: gl.CLAMP_TO_EDGE,
    }));
    map.on("sourcedata", ({ sourceId }) => { if (sourceId === "terrain") this.view = ""; });
  }

  /** To call before drawing. Does nothing while neither the camera nor the relief changes. */
  update(map: MapLibre, gl: WebGL2RenderingContext, { fov, renderTerrainHeightMap }: CustomRenderMethodInput) {
    const [x, y] = cameraGround(map, fov);
    const reach = reachOf(map, fov) / worldSize(map);
    const view = [x, y, reach, map.getPitch(), map.getBearing()].join();
    if (!renderTerrainHeightMap || view === this.view) return;
    this.view = view;
    this.version++;
    this.areas = REACHES.map((share, i) => {
      // Steps of whole pixels keep the heights still while the map moves.
      const size = 2 ** Math.ceil(Math.log2(share * reach));
      const step = size / HEIGHTS_SIZE;
      const [west, north] = [x, y].map((centre) => Math.round((centre - size / 2) / step) * step);
      renderTerrainHeightMap({ texture: this.textures[i], width: HEIGHTS_SIZE, height: HEIGHTS_SIZE, bounds: [west, north, west + size, north + size] });
      return { west, north, size };
    });
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  uniforms([x, y]: [number, number]) {
    const [u_near, u_middle, u_far] = this.textures;
    return { u_near, u_middle, u_far, u_areas: this.areas.flatMap(({ west, north, size }) => [west - x, north - y, size]) };
  }
}

/** Width of the world, in pixels. */
export const worldSize = (map: MapLibre) => 512 * 2 ** map.getZoom();

/** Distance from the camera to the centre of the view, in pixels. */
export const reachOf = (map: MapLibre, fov: number) => map.getCanvas().clientHeight / 2 / Math.tan(fov / 2);

/** Centre of the view, the world being 1 wide. */
export function centreGround(map: MapLibre) {
  const { lng, lat } = map.getCenter();
  return toTile([lng, lat], 0);
}

/** Point of the ground under the camera, the world being 1 wide. */
export function cameraGround(map: MapLibre, fov: number): [number, number] {
  const [x, y] = centreGround(map);
  const bearing = (map.getBearing() * Math.PI) / 180;
  const back = (reachOf(map, fov) * Math.sin((map.getPitch() * Math.PI) / 180)) / worldSize(map);
  return [x - back * Math.sin(bearing), y + back * Math.cos(bearing)];
}

const EARTH_CIRCUMFERENCE = 40_075_017;
/** Metres on the ground for the width of the world, at the centre of the view. */
export const worldMetres = (map: MapLibre) => EARTH_CIRCUMFERENCE * Math.cos((map.getCenter().lat * Math.PI) / 180);
