import { modulo } from "@rando/engine";
import pLimit from "p-limit";
import type { CoverSource } from "./source.ts";
import type { View } from "./view.ts";

/** Pictures across what is held, around the one under the eye. */
const SPAN = 3;

/** Reads how much of the colour lies on a place. It ends little by little, as far as the source says. */
export const coverShader = `
uniform sampler2D u_cover;
uniform vec3 u_coverColour;
/** Place of the origin in what is held, then how much of the world it covers. */
uniform vec3 u_coverPlace;
/** How far it shows, in metres, or 0 when there is none. */
uniform float u_coverReach;

vec3 covered(vec3 colour, vec2 place, float distance) {
  if (distance >= u_coverReach) return colour;
  float share = textureLod(u_cover, u_coverPlace.xy + place / u_coverPlace.z, 0.0).a;
  return mix(colour, u_coverColour, share * (1.0 - smoothstep(0.7 * u_coverReach, u_coverReach, distance)));
}`;

/** A colour laid on the ground around the eye, from pictures that belong to fixed places of the world. */
export class Cover {
  private gl: WebGL2RenderingContext;
  private repaint: () => void;
  private texture: WebGLTexture;
  private source: CoverSource | null = null;
  /** Which picture each place holds. */
  private held: string[] = [];
  /** One at a time, as each takes long to work out. Those that went out of view meanwhile are left out. */
  private queue = pLimit(1);

  constructor(gl: WebGL2RenderingContext, repaint: () => void) {
    this.gl = gl;
    this.repaint = repaint;
    this.texture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.texture);
    for (const side of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, side, gl.LINEAR);
    this.lay(null);
  }

  /** Changes what is laid, or takes it away. */
  lay(source: CoverSource | null) {
    const { gl } = this;
    this.source = source;
    this.held = [];
    const side = source ? SPAN * source.size : 1;
    gl.bindTexture(gl.TEXTURE_2D, this.texture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, side, side, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.bindTexture(gl.TEXTURE_2D, null);
    this.repaint();
  }

  /** Puts a picture in its place, or nothing. */
  private put(slot: number, size: number, picture: ImageBitmap | null) {
    const { gl } = this;
    const place = [(slot % SPAN) * size, Math.floor(slot / SPAN) * size] as const;
    for (const setting of [gl.UNPACK_FLIP_Y_WEBGL, gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL]) gl.pixelStorei(setting, false);
    gl.bindTexture(gl.TEXTURE_2D, this.texture);
    if (picture) gl.texSubImage2D(gl.TEXTURE_2D, 0, ...place, gl.RGBA, gl.UNSIGNED_BYTE, picture);
    else gl.texSubImage2D(gl.TEXTURE_2D, 0, ...place, size, size, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(size * size * 4));
    gl.bindTexture(gl.TEXTURE_2D, null);
  }

  private ask(source: CoverSource, slot: number, x: number, y: number) {
    const key = `${x}/${y}`;
    this.held[slot] = key;
    this.put(slot, source.size, null);
    const wanted = () => this.source === source && this.held[slot] === key;
    this.queue(async () => {
      if (!wanted()) return;
      const picture = await source.picture(modulo(x, 2 ** source.zoom), y);
      if (picture && wanted()) this.put(slot, source.size, picture);
      picture?.close();
      this.repaint();
    }).catch(() => { if (wanted()) this.held[slot] = ""; });
  }

  /** What the shader needs for a view, after asking for the pictures that it lacks. */
  look({ origin, uniforms: { u_eyePlace: eye, u_reach: reach, u_metres: metres } }: View, zoom: number) {
    const { source } = this;
    const far = source ? source.reach(zoom) * reach : 0;
    const across = source ? 2 ** source.zoom : 1;
    if (source && far) {
      const [column, row] = origin.map((from, axis) => (from + eye[axis]) * across);
      const [left, top] = [Math.floor(column) - 1, Math.floor(row) - 1];
      for (let i = 0; i < SPAN * SPAN; i++) {
        const [x, y] = [left + (i % SPAN), top + Math.floor(i / SPAN)];
        const slot = modulo(y, SPAN) * SPAN + modulo(x, SPAN);
        const gap = Math.hypot(Math.max(x - column, column - x - 1, 0), Math.max(y - row, row - y - 1, 0));
        if (y >= 0 && y < across && gap < far * across && this.held[slot] !== `${x}/${y}`) this.ask(source, slot, x, y);
      }
    }
    return {
      u_cover: this.texture, u_coverColour: source?.colour ?? [0, 0, 0], u_coverReach: far * metres,
      u_coverPlace: [...origin.map((from) => modulo((from * across) / SPAN, 1)), SPAN / across],
    };
  }
}
