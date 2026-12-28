export { Ground } from "./Ground.ts";
export { type Look, toRgb } from "./look.ts";
export { Scene } from "./Scene.ts";
export type { GroundSource, PhotoSun, ShownPhoto, Sun } from "./source.ts";

// For a layer that draws on the ground of the scene, and for what moves the camera.
export { groundUnder, reachOf, worldMetres, worldSize } from "./camera.ts";
export { createProgram } from "./programs.ts";
export { viewOf } from "./view.ts";
export { skyAndAirShader } from "./airShaders.ts";
export { coverShader, groundShader } from "./groundShaders.ts";
export { lightShader } from "./light.ts";
export { toneShader } from "./tone.ts";
export { projectShader } from "./view.ts";
