import type { CustomLayerInterface, CustomRenderMethodInput, CustomTerrainRenderInput, Map as MapLibre } from "maplibre-gl";
import * as twgl from "twgl.js";
import type { Sun } from "../data/sun.ts";
import { TRAIL_ZOOM } from "../store.ts";
import { type Area, cameraGround, type Heights, HEIGHTS_SIZE, heightsShader, insideShader, worldMetres } from "./Heights.ts";

const square = `#version 300 es
out vec2 v_place;
void main() {
  vec2 corner = vec2(gl_VertexID % 2, gl_VertexID / 2);
  v_place = corner;
  gl_Position = vec4(corner * 2.0 - 1.0, 0.0, 1.0);
}`;

/** Follows a ray from each point of the ground to the sun. Red is the light that gets there, green how much the slope faces it. */
const lightShader = `#version 300 es
precision highp float;
in vec2 v_place;
uniform vec3 u_area;
uniform vec3 u_sun;
uniform float u_metres;
out vec4 light;
${heightsShader}

void main() {
  vec2 world = u_area.xy + vec2(v_place.x, 1.0 - v_place.y) * u_area.z;
  float height = heightAt(world);
  float pixel = u_area.z / ${HEIGHTS_SIZE}.0;
  float east = heightAt(world + vec2(pixel, 0.0)) - heightAt(world - vec2(pixel, 0.0));
  float south = heightAt(world + vec2(0.0, pixel)) - heightAt(world - vec2(0.0, pixel));
  vec3 normal = normalize(vec3(-east, -south, 2.0 * pixel * u_metres));

  float flatPart = max(length(u_sun.xy), 0.001);
  vec2 direction = u_sun.xy / flatPart / u_metres;
  float rise = u_sun.z / flatPart;
  float reached = 1.0;
  float away = max(pixel * u_metres, 10.0) * 1.5;
  for (int i = 0; i < 96; i++) {
    float ray = height + 2.0 + away * rise;
    if (ray > 9000.0) break;
    // The sun is not a point, so shadows get softer with distance.
    reached = min(reached, 0.5 + (ray - heightAt(world + direction * away)) / (away * 0.03));
    if (reached <= 0.0) break;
    away *= 1.065;
  }
  light = vec4(clamp(reached, 0.0, 1.0), max(dot(normal, u_sun), 0.0), 0.0, 1.0);
}`;

/** Shade of a place, in the opacity, and its colour. The sun warms what it reaches when it is low. */
export const shadeShader = `
uniform highp sampler2D u_lights[3];
uniform vec3 u_lit[3];
uniform float u_altitude;
uniform float u_slopes;
uniform float u_strength;

vec4 shadeAt(vec2 world) {
  vec2 near = (world - u_lit[0].xy) / u_lit[0].z;
  vec2 middle = (world - u_lit[1].xy) / u_lit[1].z;
  vec2 far = (world - u_lit[2].xy) / u_lit[2].z;
  float level = max(sin(radians(u_altitude)), 0.0);
  vec2 light = inside(near) ? texture(u_lights[0], vec2(near.x, 1.0 - near.y)).rg
    : inside(middle) ? texture(u_lights[1], vec2(middle.x, 1.0 - middle.y)).rg
    : inside(far) ? texture(u_lights[2], vec2(far.x, 1.0 - far.y)).rg : vec2(1.0, level);

  float night = 1.0 - smoothstep(-8.0, 2.0, u_altitude);
  float direct = smoothstep(-0.8, 2.0, u_altitude);
  float facing = clamp(light.g / max(level, 0.3), 0.0, 1.0);
  float lit = light.r * mix(1.0, facing, u_slopes) * direct;
  float shade = mix(0.55 * (1.0 - lit), 0.74, night) * u_strength;
  float warmth = lit * (1.0 - smoothstep(3.0, 22.0, u_altitude)) * 0.2 * u_strength;
  return vec4(vec3(0.04, 0.07, 0.16) * shade + vec3(1.0, 0.5, 0.2) * warmth, shade);
}`;

const groundShader = `#version 300 es
precision highp float;
in vec2 v_place;
uniform float u_size;
out vec4 colour;
${insideShader}
${shadeShader}

void main() { colour = shadeAt(vec2(v_place.x, 1.0 - v_place.y) * u_size); }`;

/** Areas that contain nothing. */
const NOWHERE = [9, 9, 1, 9, 9, 1, 9, 9, 1];

/** Shadows that mountains cast at a given time, painted on the ground under the labels and the trails. */
export class SunLayer implements CustomLayerInterface {
  readonly id = "sun";
  readonly type = "custom";
  terrainTileRevision = 0;

  private map!: MapLibre;
  private light!: twgl.ProgramInfo;
  private shade!: twgl.ProgramInfo;
  private pictures: twgl.FramebufferInfo[] = [];
  private empty: WebGLVertexArrayObject | null = null;
  private areas: Area[] = [];
  private sun: Sun | null = null;
  private slopes = 0;
  /** State of the pictures: the version of the heights and the sun they were made with. */
  private made: { version: number; sun: Sun | null } = { version: -1, sun: null };
  private heights: Heights;

  constructor(heights: Heights) {
    this.heights = heights;
  }

  /** The drawn map already shades its slopes, photos do not. */
  set(sun: Sun | null, slopes: boolean) {
    this.sun = sun;
    this.slopes = slopes ? 0.7 : 0;
    this.terrainTileRevision++;
    this.map?.triggerRepaint();
  }

  onAdd(map: MapLibre, gl: WebGL2RenderingContext) {
    this.map = map;
    this.heights.start(map, gl);
    const context = gl as unknown as WebGLRenderingContext;
    this.light = twgl.createProgramInfo(context, [square, lightShader]);
    this.shade = twgl.createProgramInfo(context, [square, groundShader]);
    this.pictures = [0, 1, 2].map(() => twgl.createFramebufferInfo(context, [{ minMag: gl.LINEAR, wrap: gl.CLAMP_TO_EDGE }], HEIGHTS_SIZE, HEIGHTS_SIZE));
    this.empty = gl.createVertexArray();
    this.made = { version: -1, sun: null };
  }

  onRemove(_: MapLibre, gl: WebGL2RenderingContext) {
    for (const { framebuffer, attachments } of this.pictures) {
      gl.deleteFramebuffer(framebuffer);
      gl.deleteTexture(attachments[0]);
    }
    gl.deleteProgram(this.light.program);
    gl.deleteProgram(this.shade.program);
    gl.deleteVertexArray(this.empty);
  }

  prerender(gl: WebGL2RenderingContext, input: CustomRenderMethodInput) {
    if (!this.sun || this.map.getZoom() < TRAIL_ZOOM) return;
    this.heights.update(this.map, gl, input);
    const { version } = this.heights;
    const known = this.made.sun === this.sun && (this.made.version === version || this.map.isMoving());
    if (known || !this.heights.areas.length) return;
    this.made = { version, sun: this.sun };
    this.areas = this.heights.areas;

    const camera = cameraGround(this.map, input.fov);
    const [azimuth, altitude] = [this.sun.azimuth, this.sun.altitude].map((angle) => (angle * Math.PI) / 180);
    gl.useProgram(this.light.program);
    gl.bindVertexArray(this.empty);
    for (const test of [gl.DEPTH_TEST, gl.STENCIL_TEST, gl.CULL_FACE, gl.BLEND, gl.SCISSOR_TEST]) gl.disable(test);
    gl.colorMask(true, true, true, true);
    twgl.setUniforms(this.light, {
      ...this.heights.uniforms(camera), u_metres: worldMetres(this.map),
      u_sun: [Math.sin(azimuth) * Math.cos(altitude), -Math.cos(azimuth) * Math.cos(altitude), Math.sin(altitude)],
    });
    this.areas.forEach(({ west, north, size }, i) => {
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.pictures[i].framebuffer);
      gl.viewport(0, 0, HEIGHTS_SIZE, HEIGHTS_SIZE);
      twgl.setUniforms(this.light, { u_area: [west - camera[0], north - camera[1], size] });
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    });
    gl.bindVertexArray(null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    // The ground of this frame is already chosen, so the next one shows the new light.
    this.terrainTileRevision++;
    this.map.triggerRepaint();
  }

  render() {}

  /** Light around a place of the world, for what is drawn on the ground. */
  uniforms([x, y]: [number, number]) {
    const zoom = this.map.getZoom();
    const near = zoom >= TRAIL_ZOOM && this.areas.length;
    return {
      u_lights: this.pictures.map(({ attachments }) => attachments[0]),
      u_lit: near ? this.areas.flatMap(({ west, north, size }) => [west - x, north - y, size]) : NOWHERE,
      u_altitude: this.sun?.altitude ?? 90, u_slopes: this.slopes,
      // Seen from afar, it is not the same time everywhere.
      u_strength: this.sun ? Math.min(1, Math.max(0, (zoom - 6) / 3)) : 0,
    };
  }

  renderToTerrainTile(gl: WebGL2RenderingContext, { tileID: { canonical: { x, y, z }, wrap = 0 } }: CustomTerrainRenderInput) {
    if (!this.sun) return;
    const u_size = 1 / 2 ** z;
    gl.useProgram(this.shade.program);
    gl.bindVertexArray(this.empty);
    gl.disable(gl.CULL_FACE);
    twgl.setUniforms(this.shade, { ...this.uniforms([x * u_size + wrap, y * u_size]), u_size });
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.bindVertexArray(null);
  }
}
