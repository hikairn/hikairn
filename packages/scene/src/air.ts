import type { ProgramInfo } from "twgl.js";
import { boxShader, CLEAR, clearShader, GLOW, glowShader, HIGHEST, LOWEST, SIDE, SKY, SKY_LIGHT, skyLightShader, skyShader, SLICES, SUMMIT } from "./airShaders.ts";
import { createTable, fillTable, type Table } from "./pictures.ts";
import { createSquareProgram } from "./square.ts";
import type { View } from "./view.ts";

/** Height at which the usual light is measured, in metres. */
const USUAL_HEIGHT = 1000;
/** How much the eye gets used to a weaker light: 1 would hide the evening. */
const ADAPTATION = 0.75;

export const brightness = ([red, green, blue]: number[]) => 0.21 * red + 0.72 * green + 0.07 * blue;

/** The air of the whole scene: tables that never change, then those of each view. */
export class Air {
  private gl: WebGL2RenderingContext;
  private clear: Table;
  private glow: Table;
  private skyLight: Table;
  private sky: Table;
  private box: Table;
  /** Tables that never change, by the name under which shaders read them. */
  private fixed: { name: string; table: Table; program: ProgramInfo }[];
  /** What the sky was last drawn for. */
  private skyState = "";
  private skyProgram: ProgramInfo;
  private boxProgram: ProgramInfo;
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
    this.box = createTable(gl, [SIDE * SLICES, SIDE * 2]);
    this.fixed = [
      { name: "u_clearTable", table: this.clear, program: createSquareProgram(gl, clearShader) },
      { name: "u_glowTable", table: this.glow, program: createSquareProgram(gl, glowShader) },
      { name: "u_skyLightTable", table: this.skyLight, program: createSquareProgram(gl, skyLightShader) },
    ];
    this.skyProgram = createSquareProgram(gl, skyShader);
    this.boxProgram = createSquareProgram(gl, boxShader);
  }

  /** Fills the tables that never change, once their shaders are compiled. Each one reads those before it. */
  start(usualAltitude: number) {
    const { gl } = this;
    const read: Record<string, WebGLTexture> = {};
    for (const { name, table, program } of this.fixed) {
      fillTable(gl, table, program, read);
      read[name] = table.texture;
    }

    const [width, rows] = SKY_LIGHT;
    const pixels = new Float32Array(width * 4);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.skyLight.framebuffer);
    gl.readPixels(0, rows / 2 + Math.round((USUAL_HEIGHT / SUMMIT) * (rows / 2 - 1)), width, 1, gl.RGBA, gl.FLOAT, pixels);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    this.flat = Array.from({ length: width }, (_, i) => [...pixels.subarray(i * 4, i * 4 + 3)]);
    this.usual = this.flatAt(usualAltitude);
    this.sunOutside = this.usual.map((value) => 1 / value);
  }

  private flatAt(altitude: number) {
    const place = Math.min(1, Math.max(0, (altitude - LOWEST) / (HIGHEST - LOWEST))) * (this.flat.length - 1);
    const first = Math.min(Math.floor(place), this.flat.length - 2);
    return this.flat[first].map((value, i) => value + (this.flat[first + 1][i] - value) * (place - first));
  }

  /** The eye opens as the light fades. */
  exposureAt = (altitude: number) => (brightness(this.flatAt(altitude)) / brightness(this.usual) + 1e-4) ** -ADAPTATION;

  /** What shaders need to know of the light, whatever the view. */
  uniforms = () => ({ u_clearTable: this.clear.texture, u_glowTable: this.glow.texture, u_skyLightTable: this.skyLight.texture, u_sunOutside: this.sunOutside });

  /** Works out the sky of a view, with the haze in front of the ground, and gives what shaders need to read them. */
  look({ uniforms }: View, ground: { u_sunSide: number[] }) {
    const all = { ...ground, ...uniforms };
    // The sky is the same in all directions of the screen, and a step of a hundredth in height does not show.
    const heights = [uniforms.u_eyeHeight, uniforms.u_groundHeight].map((height) => Math.round(100 * Math.log(Math.max(height, 0) + 100)));
    const state = [...heights, ...ground.u_sunSide.map((value) => value.toFixed(3))].join();
    if (state !== this.skyState) fillTable(this.gl, this.sky, this.skyProgram, all);
    this.skyState = state;
    fillTable(this.gl, this.box, this.boxProgram, all);
    return { u_sky: this.sky.texture, u_air: this.box.texture };
  }
}
