import { clamp, mix } from "@hikairn/engine";
import type { ProgramInfo } from "twgl.js";
import {
  CLEAR,
  clearShader,
  GLOW,
  glowShader,
  HIGHEST,
  LOWEST,
  SKY,
  SKY_LIGHT,
  skyLightShader,
  skyShader,
  SUMMIT,
} from "./airShaders.ts";
import { createTable, fillTable, type Table } from "./pictures.ts";
import { createSquareProgram } from "./square.ts";
import { brightness } from "./tone.ts";

/** Height at which the usual light is measured, in meters. */
const USUAL_HEIGHT = 1000;
/** How much the eye gets used to a weaker light: 1 would hide the evening. */
const ADAPTATION = 0.75;
/** Light of the darkest night for the eye, so that it never opens without end. */
const DARKEST = 1e-4;
/**
 * Height added to all, in meters, then steps for each time that it is 2.7 times higher: smaller
 * changes do not show in the sky.
 */
const [LOW, STEPS] = [100, 100];

/** The air of the whole scene: tables that never change, then those of each view. */
export class Air {
  private gl: WebGL2RenderingContext;
  private clear: Table;
  private glow: Table;
  private skyLight: Table;
  private sky: Table;
  /** Tables that never change, by the name under which shaders read them. */
  private fixed: { name: string; table: Table; program: ProgramInfo }[];
  /** What the sky was last drawn for. */
  private skyState = "";
  private skyProgram: ProgramInfo;
  /** Light of open flat ground, by altitude of the sun. */
  private flat: number[][] = [];
  /** Light of the sun before it crosses the air, so that open flat ground gets 1 in the usual light. */
  private sunOutside: number[] = [];
  private usual: number[] = [];

  constructor(gl: WebGL2RenderingContext) {
    this.gl = gl;
    this.clear = createTable(gl, CLEAR);
    this.glow = createTable(gl, GLOW);
    this.skyLight = createTable(gl, SKY_LIGHT);
    this.sky = createTable(gl, SKY);
    this.fixed = [
      { name: "u_clearTable", table: this.clear, program: createSquareProgram(gl, clearShader) },
      { name: "u_glowTable", table: this.glow, program: createSquareProgram(gl, glowShader) },
      {
        name: "u_skyLightTable",
        table: this.skyLight,
        program: createSquareProgram(gl, skyLightShader),
      },
    ];
    this.skyProgram = createSquareProgram(gl, skyShader);
  }

  /**
   * Fills the tables that never change, once their shaders are compiled. Each one reads those
   * before it.
   */
  start(usualAltitude: number) {
    if (this.flat.length) return;
    const { gl } = this;
    const read: Record<string, WebGLTexture> = {};
    for (const { name, table, program } of this.fixed) {
      fillTable(gl, table, program, read);
      read[name] = table.texture;
    }

    const [width, rows] = SKY_LIGHT;
    const pixels = new Float32Array(width * 4);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.skyLight.framebuffer);
    gl.readPixels(
      0,
      rows / 2 + Math.round((USUAL_HEIGHT / SUMMIT) * (rows / 2 - 1)),
      width,
      1,
      gl.RGBA,
      gl.FLOAT,
      pixels,
    );
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    this.flat = Array.from({ length: width }, (_, i) => [...pixels.subarray(i * 4, i * 4 + 3)]);
    this.usual = this.flatAt(usualAltitude);
    this.sunOutside = this.usual.map((value) => 1 / value);
  }

  private flatAt(altitude: number) {
    const place = clamp((altitude - LOWEST) / (HIGHEST - LOWEST)) * (this.flat.length - 1);
    const first = Math.min(Math.floor(place), this.flat.length - 2);
    return this.flat[first].map((value, i) => mix(value, this.flat[first + 1][i], place - first));
  }

  /** The eye opens as the light fades. */
  exposureAt = (altitude: number) =>
    (brightness(this.flatAt(altitude)) / brightness(this.usual) + DARKEST) ** -ADAPTATION;

  /** What shaders need to know of the light, whatever the view, for how much the eye is open. */
  uniforms = (exposure: number) => ({
    u_clearTable: this.clear.texture,
    u_glowTable: this.glow.texture,
    u_skyLightTable: this.skyLight.texture,
    u_sunOutside: this.sunOutside.map((light) => light * exposure),
  });

  /** Works out the sky of a view, and gives what shaders need to read it. */
  look(uniforms: { u_eyeHeight: number; u_groundHeight: number; u_sunSide: number[] }) {
    // The sky is the same in all directions of the screen.
    const heights = [uniforms.u_eyeHeight, uniforms.u_groundHeight].map((height) =>
      Math.round(STEPS * Math.log(Math.max(height, 0) + LOW)),
    );
    const state = [...heights, ...uniforms.u_sunSide.map((value) => value.toFixed(3))].join();
    if (state !== this.skyState) fillTable(this.gl, this.sky, this.skyProgram, uniforms);
    this.skyState = state;
    return { u_sky: this.sky.texture };
  }
}
