import type { CustomLayerInterface, CustomRenderMethodInput, Map as MapLibre } from "maplibre-gl";
import * as twgl from "twgl.js";
import { TRAIL_ZOOM } from "../store.ts";
import { type Ground, lightShader } from "./Ground.ts";
import { cameraGround, reachOf, worldSize } from "./Heights.ts";
import { square } from "./square.ts";

/**
 * Lights what the map has drawn so far, whether photos or colours: the sun, the sky and the air in between.
 * Everything is worked out for each pixel of the screen, from its place in the world.
 */
const sceneShader = `#version 300 es
precision highp float;
precision highp int;
in vec2 v_place;
uniform sampler2D u_colours;
uniform highp sampler2D u_depths;
uniform mat4 u_toWorld;
uniform vec3 u_eye;
uniform float u_depthRange;
uniform float u_reach;
uniform float u_level;
uniform float u_strength;
uniform vec3 u_air;
out vec4 colour;
${lightShader}

/** Molecules scatter blue the most. Dust and water scatter every colour, mostly forward. Per metre, at sea level. */
const vec3 MOLECULES = vec3(5.8e-6, 13.5e-6, 33.1e-6);
const vec3 HAZE = vec3(4e-6);
const float MOLECULES_HEIGHT = 8000.0;
const float HAZE_HEIGHT = 1500.0;

/** Mean density of the air between two heights, compared to sea level. */
float density(float from, float to, float height) {
  float lower = max(min(from, to), 0.0) / height;
  float upper = max(max(from, to), 0.0) / height;
  return upper - lower < 0.001 ? exp(-lower) : (exp(-lower) - exp(-upper)) / (upper - lower);
}

/** Puts the air in front of a colour. */
vec3 throughAir(vec3 seen, vec3 ray, vec3 molecules, vec3 haze) {
  float towards = dot(ray, u_sun);
  float glow = 0.51 / pow(1.49 - 1.4 * towards, 1.5);
  vec3 all = molecules + haze;
  vec3 scattered = (molecules * 0.75 * (1.0 + towards * towards) + haze * glow) / max(all, 1e-6);
  return mix(u_air * scattered, seen, exp(-all));
}

/** Keeps bright places from burning out, as film does. */
vec3 film(vec3 light) {
  light *= 0.9;
  return mix(light, 0.5 + 0.5 * tanh((light - 0.5) / 0.5), step(0.5, light));
}

void main() {
  vec4 drawn = texture(u_colours, v_place);
  vec3 own = pow(drawn.rgb, vec3(2.2));
  float depth = texture(u_depths, v_place).r;
  bool ground = depth < 1.0;
  vec4 point = u_toWorld * vec4(v_place * 2.0 - 1.0, ground ? min(depth / u_depthRange, 1.0) * 2.0 - 1.0 : 1.0, 1.0);
  vec3 place = point.xyz / point.w;
  vec3 path = (place - u_eye) * vec3(u_metres, u_metres, 1.0);
  float distance = length(path);
  vec3 ray = path / distance;
  vec3 lit;
  if (ground) {
    float level = u_level + log2(distance / u_metres / u_reach);
    lit = own * lightAt(place.xy, level);
    // Photos were taken through the air above, so only the rest of the way counts.
    float further = distance - abs(path.z);
    lit = throughAir(lit, ray, MOLECULES * density(u_eye.z, place.z, MOLECULES_HEIGHT) * further, HAZE * density(u_eye.z, place.z, HAZE_HEIGHT) * further);
  } else {
    float rise = max(ray.z, 0.0);
    // Air crossed up to space, compared to right above.
    float air = 1.0 / (rise + 0.025 * exp(-11.0 * rise));
    lit = throughAir(vec3(0.0), ray, MOLECULES * MOLECULES_HEIGHT * exp(-u_eye.z / MOLECULES_HEIGHT) * air, HAZE * HAZE_HEIGHT * exp(-u_eye.z / HAZE_HEIGHT) * air);
  }
  vec3 shown = pow(mix(own, film(lit), u_strength), vec3(1.0 / 2.2));
  // A little noise hides the steps between close shades of the sky.
  float noise = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5;
  colour = vec4(shown + noise / 255.0, 1.0);
}`;

interface Copy {
  width: number;
  height: number;
  framebuffer: WebGLFramebuffer;
  colours: WebGLTexture;
  depths: WebGLTexture;
}

/** Holds a copy of the screen that shaders can read, with its depth. */
function createCopy(gl: WebGL2RenderingContext, width: number, height: number): Copy {
  const framebuffer = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
  const [colours, depths] = ([[gl.RGBA8, gl.COLOR_ATTACHMENT0], [gl.DEPTH24_STENCIL8, gl.DEPTH_STENCIL_ATTACHMENT]] as const).map(([format, attachment]) => {
    const texture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texStorage2D(gl.TEXTURE_2D, 1, format, width, height);
    for (const setting of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, setting, gl.NEAREST);
    for (const setting of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, setting, gl.CLAMP_TO_EDGE);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, attachment, gl.TEXTURE_2D, texture, 0);
    return texture;
  });
  return { width, height, framebuffer, colours, depths };
}

export class Scene implements CustomLayerInterface {
  readonly id = "scene";
  readonly type = "custom";
  readonly renderingMode = "3d";

  private map!: MapLibre;
  private program!: twgl.ProgramInfo;
  private vertices!: WebGLVertexArrayObject;
  private copy: Copy | null = null;
  private ground: Ground;
  /** Share of the depth given to the ground, which depends on the number of layers. Asking for it stops the graphics card. */
  private depthRange = 0;

  constructor(ground: Ground) {
    this.ground = ground;
  }

  onAdd(map: MapLibre, gl: WebGL2RenderingContext) {
    this.map = map;
    this.ground.start(map, gl);
    this.program = twgl.createProgramInfo(gl as unknown as WebGLRenderingContext, [square, sceneShader]);
    this.vertices = gl.createVertexArray();
    this.copy = null;
    map.on("styledata", this.forgetDepth);
  }

  private forgetDepth = () => void (this.depthRange = 0);

  onRemove(map: MapLibre, gl: WebGL2RenderingContext) {
    map.off("styledata", this.forgetDepth);
    this.free(gl);
    gl.deleteProgram(this.program.program);
    gl.deleteVertexArray(this.vertices);
  }

  private free(gl: WebGL2RenderingContext) {
    if (!this.copy) return;
    gl.deleteFramebuffer(this.copy.framebuffer);
    for (const texture of [this.copy.colours, this.copy.depths]) gl.deleteTexture(texture);
    this.copy = null;
  }

  prerender(_: WebGL2RenderingContext, { fov }: CustomRenderMethodInput) {
    if (this.map.getZoom() > TRAIL_ZOOM) this.ground.update(fov);
  }

  render(gl: WebGL2RenderingContext, { fov, modelViewProjectionMatrix: matrix }: CustomRenderMethodInput) {
    const strength = Math.min(1, this.map.getZoom() - TRAIL_ZOOM);
    // From further away the Earth is round, and it is not the same time everywhere.
    if (strength <= 0) return;
    this.depthRange ||= gl.getParameter(gl.DEPTH_RANGE)[1];
    const { drawingBufferWidth: width, drawingBufferHeight: height } = gl;
    if (this.copy?.width !== width || this.copy.height !== height) {
      this.free(gl);
      this.copy = createCopy(gl, width, height);
    }
    const { framebuffer, colours, depths } = this.copy!;
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, framebuffer);
    gl.blitFramebuffer(0, 0, width, height, 0, 0, width, height, gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT, gl.NEAREST);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);

    const world = worldSize(this.map);
    const camera = cameraGround(this.map, fov);
    // Relative to the ground under the camera, as positions in the whole world are too large for the graphics card.
    const near = twgl.m4.multiply(matrix as unknown as Float32Array, twgl.m4.scale(twgl.m4.translation([camera[0] * world, camera[1] * world, 0], Array(16)), [world, world, 1], Array(16)), Array(16));
    const toWorld = twgl.m4.inverse(near, Array(16)) as number[];
    // The camera is where every line of sight meets.
    const eye = [8, 9, 10].map((i) => toWorld[i] / toWorld[11]);

    gl.useProgram(this.program.program);
    gl.bindVertexArray(this.vertices);
    for (const test of [gl.DEPTH_TEST, gl.STENCIL_TEST, gl.CULL_FACE, gl.BLEND]) gl.disable(test);
    gl.depthMask(false);
    twgl.setUniforms(this.program, {
      ...this.ground.uniforms(camera),
      u_colours: colours, u_depths: depths, u_toWorld: toWorld, u_eye: eye,
      u_depthRange: this.depthRange, u_reach: reachOf(this.map, fov) / world, u_level: this.ground.levelAt(this.map.getZoom()), u_strength: strength,
    });
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.bindVertexArray(null);
    gl.depthMask(true);
  }
}
