import { modulo, squareOf } from "@hikairn/engine";
import { createTexture, sendAsIs } from "./pictures.ts";
import type { CoverSource } from "./source.ts";
import { Tiles } from "./Tiles.ts";
import type { flatViewOf, View } from "./view.ts";

/** Pictures across what is held, around the one under the eye. */
const SPAN = 7;
/** Part of its reach from which the color starts to fade. */
const FADE = 0.7;

/** Reads how much of the color lies on a place. It ends little by little, as far as the source says. */
export const coverShader = `
uniform sampler2D u_cover;
uniform vec3 u_coverColor;
/** Place of the origin in what is held, then how much of the world it covers. */
uniform vec3 u_coverPlace;
/** How far it shows, in meters, or 0 when there is none. */
uniform float u_coverReach;

vec3 covered(vec3 color, vec2 place, float distance) {
  if (distance >= u_coverReach) return color;
  float share = textureLod(u_cover, u_coverPlace.xy + place / u_coverPlace.z, 0.0).a;
  return mix(color, u_coverColor, share * (1.0 - smoothstep(${FADE} * u_coverReach, u_coverReach, distance)));
}`;

/** A color laid on the ground around the eye, from pictures that belong to fixed places of the world. */
export class Cover {
  private gl: WebGL2RenderingContext;
  private repaint: () => void;
  private texture: WebGLTexture | null = null;
  private source: CoverSource | null = null;
  private pictures?: Tiles<Uint8Array>;
  /** Which picture each part of the texture holds. */
  private laid: (Uint8Array | null)[] = [];

  constructor(gl: WebGL2RenderingContext, repaint: () => void) {
    this.gl = gl;
    this.repaint = repaint;
  }

  /** Changes what is laid, or takes it away. */
  lay(source: CoverSource | null) {
    const { gl } = this;
    this.source = source;
    this.laid = [];
    this.pictures?.clear();
    // The next one loads what it needs while one is worked out.
    this.pictures = source ? new Tiles({ atOnce: 2, load: ({ x, y }) => source.picture(x, y), ready: this.repaint }) : undefined;
    const side = source ? SPAN * source.size : 1;
    gl.deleteTexture(this.texture);
    // Each picture has its part of the texture, wherever the eye goes, so it goes on from one side to the other.
    this.texture = createTexture(gl, [side, side], { format: gl.RGBA8, wrap: gl.REPEAT });
    this.repaint();
  }

  /** Puts a picture in its part of the texture, or nothing. */
  private put(slot: number, size: number, picture: Uint8Array | null) {
    const { gl } = this;
    const place = [(slot % SPAN) * size, Math.floor(slot / SPAN) * size] as const;
    sendAsIs(gl);
    gl.bindTexture(gl.TEXTURE_2D, this.texture);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, ...place, size, size, gl.RGBA, gl.UNSIGNED_BYTE, picture ?? new Uint8Array(size * size * 4));
    gl.bindTexture(gl.TEXTURE_2D, null);
  }

  /** What the shader needs for a view, after asking for the pictures that it lacks. */
  look({ origin, uniforms: { u_eyePlace: eye, u_reach: reach, u_meters: meters } }: View | ReturnType<typeof flatViewOf>, zoom: number) {
    const { source, pictures } = this;
    const far = source ? source.reach(zoom) * reach : 0;
    const across = source ? 2 ** source.zoom : 1;
    if (source && pictures && far) {
      const [column, row] = origin.map((from, axis) => (from + eye[axis]) * across);
      const [west, north] = [column, row].map((place) => Math.floor(place) - (SPAN - 1) / 2);
      const [middle, center] = origin.map((from) => from * across - 0.5);
      const wanted = squareOf(west, north, SPAN).map(([x, y]) => ({ zoom: source.zoom, x, y })).filter(({ x, y }) => {
        const gap = Math.hypot(Math.max(x - column, column - x - 1, 0), Math.max(y - row, row - y - 1, 0));
        return y >= 0 && y < across && gap < far * across;
      // Around the center of the view first, as it is what one looks at.
      }).sort((a, b) => Math.hypot(a.x - middle, a.y - center) - Math.hypot(b.x - middle, b.y - center));
      pictures.want(wanted);
      for (const place of wanted) {
        const slot = modulo(place.y, SPAN) * SPAN + modulo(place.x, SPAN);
        const picture = pictures.get(place) ?? null;
        if (this.laid[slot] === picture) continue;
        this.laid[slot] = picture;
        this.put(slot, source.size, picture);
      }
    }
    return {
      u_cover: this.texture, u_coverColor: source?.color ?? [0, 0, 0], u_coverReach: far * meters,
      u_coverPlace: [...origin.map((from) => modulo((from * across) / SPAN, 1)), SPAN / across],
    };
  }
}
