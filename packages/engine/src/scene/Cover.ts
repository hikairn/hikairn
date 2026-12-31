import { isIn, modulo, type Place, squareOf } from "@hikairn/engine";
import { createTexture, sendAsIs } from "./pictures.ts";
import { Relay } from "./Relay.ts";
import type { CoverSource } from "./source.ts";
import { Tiles } from "./Tiles.ts";
import type { flatViewOf, View } from "./view.ts";

/** Pictures across what is held, around the one under the eye. */
const SPAN = 7;
/** How many of them are held on each side of that one, at least. */
const ASIDE = (SPAN - 1) / 2;

/** How many can lie one on the other. */
export const COVERS = 2;

/**
 * Reads how much of each color lies on a place. It ends little by little, as far as its source
 * says.
 */
export const coverShader = `
struct Cover {
  vec3 color;
  /** Place of the origin in what is held, then how much of the world it covers. */
  vec3 place;
  /** Place of the eye from the origin, around which it is held. */
  vec2 eye;
  /** Where it starts to fade, then where it is gone, in meters, or 0 when there is none. */
  vec2 reach;
  /** How much of the color shows inside, then on the limit. */
  vec2 shown;
};
uniform Cover u_covers[${COVERS}];
uniform sampler2D u_coverPictures[${COVERS}];

/** How far from the eye pictures end, as a share of what is held. */
const float HELD = ${(ASIDE / SPAN).toFixed(4)};
/** Width of the limits, in points of the screen. */
const float LIMIT = 2.0;

vec3 coveredBy(Cover cover, sampler2D pictures, vec3 color, vec2 place, float distance) {
  if (distance >= cover.reach.y) return color;
  float inside = textureLod(pictures, cover.place.xy + place / cover.place.z, 0.0).r;
  // The limit is halfway between inside and outside. It is drawn on the screen, so it stays as thin
  // at any zoom.
  float change = max(length(vec2(dFdx(inside), dFdy(inside))), 1e-4);
  float share = max(
    inside * cover.shown.x,
    cover.shown.y * strokeAt(abs(inside - 0.5) / change, LIMIT * u_pixelRatio));
  vec2 away = abs(place - cover.eye) / cover.place.z;
  share *= 1.0 - smoothstep(0.9 * HELD, HELD, max(away.x, away.y));
  return mix(color, cover.color,
    share * (1.0 - smoothstep(cover.reach.x, cover.reach.y, distance)));
}

vec3 covered(vec3 color, vec2 place, float distance) {
  ${Array.from({ length: COVERS }, (_, i) => `color = coveredBy(u_covers[${i}], u_coverPictures[${i}], color, place, distance);`).join("\n  ")}
  return color;
}`;

type Seen = View | ReturnType<typeof flatViewOf>;

/** The pictures of a source on the graphics card. */
class Pictures {
  readonly texture: WebGLTexture;
  readonly source: CoverSource;
  private gl: WebGL2RenderingContext;
  private tiles: Tiles<Uint8Array>;
  /** Which picture each part of the texture holds. */
  private laid: (Uint8Array | null)[] = [];

  constructor(gl: WebGL2RenderingContext, source: CoverSource, ready: () => void) {
    this.gl = gl;
    this.source = source;
    // Each picture has its part of the texture, wherever the eye goes, so it goes on from one side
    // to the other.
    this.texture = createTexture(gl, [SPAN * source.size, SPAN * source.size], {
      format: gl.R8,
      wrap: gl.REPEAT,
    });
    this.tiles = new Tiles({ turn: source.turn, load: ({ x, y }) => source.picture(x, y), ready });
  }

  get waits() {
    return this.tiles.waiting;
  }

  /**
   * How much shows at a zoom, then where it starts to fade and where it is gone, as a part of the
   * world.
   */
  shownIn({ uniforms: { u_reach: reach } }: Seen, zoom: number) {
    const { strength, reach: ends } = this.source.shownAt(zoom) ?? { strength: 0, reach: [0, 0] };
    return { strength, reach: ends.map((part) => part * reach) };
  }

  /**
   * Asks for the pictures of a view, on the tiles that it shows, and puts those that are there in
   * their part of the texture.
   */
  want(view: Seen, zoom: number, tiles: Place[]) {
    const {
      origin,
      uniforms: { u_eyePlace: eye },
    } = view;
    const { source } = this;
    const [, far] = this.shownIn(view, zoom).reach;
    if (!far) return;
    const across = 2 ** source.zoom;
    const [column, row] = origin.map((from, axis) => (from + eye[axis]) * across);
    const [west, north] = [column, row].map((place) => Math.floor(place) - ASIDE);
    const [middle, center] = origin.map((from) => from * across - 0.5);
    const wanted = squareOf(west, north, SPAN)
      .map(([x, y]) => ({ zoom: source.zoom, x, y }))
      .filter((place) => {
        const { x, y } = place;
        const gap = Math.hypot(
          Math.max(x - column, column - x - 1, 0),
          Math.max(y - row, row - y - 1, 0),
        );
        return (
          y >= 0 &&
          y < across &&
          gap < far * across &&
          tiles.some((tile) => isIn(tile, place) || isIn(place, tile))
        );
        // Around the center of the view first, as it is what one looks at.
      })
      .sort(
        (a, b) => Math.hypot(a.x - middle, a.y - center) - Math.hypot(b.x - middle, b.y - center),
      );
    this.tiles.want(wanted);
    for (const place of wanted) {
      const slot = modulo(place.y, SPAN) * SPAN + modulo(place.x, SPAN);
      const picture = this.tiles.get(place) ?? null;
      if (this.laid[slot] !== picture) this.put(slot, picture);
    }
  }

  /** Puts a picture in its part of the texture, or nothing. */
  private put(slot: number, picture: Uint8Array | null) {
    const {
      gl,
      source: { size },
    } = this;
    this.laid[slot] = picture;
    sendAsIs(gl);
    gl.bindTexture(gl.TEXTURE_2D, this.texture);
    gl.texSubImage2D(
      gl.TEXTURE_2D,
      0,
      (slot % SPAN) * size,
      Math.floor(slot / SPAN) * size,
      size,
      size,
      gl.RED,
      gl.UNSIGNED_BYTE,
      picture ?? new Uint8Array(size * size),
    );
    gl.bindTexture(gl.TEXTURE_2D, null);
  }

  free() {
    this.tiles.clear();
    this.gl.deleteTexture(this.texture);
  }
}

/**
 * A color laid on the ground around the eye, from pictures that belong to fixed places of the
 * world.
 */
export class Cover {
  private gl: WebGL2RenderingContext;
  private repaint: () => void;
  private pictures = new Relay<Pictures>();
  /** A shader needs something to read. */
  private empty: WebGLTexture;

  constructor(gl: WebGL2RenderingContext, repaint: () => void) {
    this.gl = gl;
    this.repaint = repaint;
    this.empty = createTexture(gl, [1, 1], { format: gl.R8 });
  }

  /** Changes what is laid, or takes it away. */
  lay(source: CoverSource | null) {
    this.pictures.lay(source ? new Pictures(this.gl, source, this.repaint) : undefined);
    this.repaint();
  }

  /**
   * What the shader needs for a view, after asking for the pictures that it lacks on the tiles that
   * it shows.
   */
  look(view: Seen, zoom: number, tiles: Place[]) {
    const {
      origin,
      uniforms: { u_eyePlace: eye, u_meters: meters },
    } = view;
    this.pictures.follow((pictures) => pictures.want(view, zoom, tiles));
    const { shown } = this.pictures;
    if (!shown)
      return {
        picture: this.empty,
        cover: { color: [0, 0, 0], place: [0, 0, 1], eye, reach: [0, 0], shown: [0, 0] },
      };
    const {
      source: { color, zoom: level, inside = 1, limit = 0 },
      texture: picture,
    } = shown;
    const { strength, reach } = shown.shownIn(view, zoom);
    const across = 2 ** level;
    return {
      picture,
      cover: {
        color,
        place: [...origin.map((from) => modulo((from * across) / SPAN, 1)), SPAN / across],
        eye,
        reach: reach.map((end) => end * meters),
        shown: [inside, limit].map((share) => share * strength),
      },
    };
  }
}
