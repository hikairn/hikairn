import { Tree } from "@dgreenheck/ez-tree";
import * as THREE from "three";

/** From the conifers of the heights to the round trees of the valleys. */
const KINDS = [
  { preset: "Pine Medium", branch: { children: { 0: 130 }, start: { 1: 0.06 }, length: { 1: 17 } }, leaves: { count: 34, size: 2 } },
  { preset: "Pine Large", branch: { children: { 0: 120 }, start: { 1: 0.12 } }, leaves: { size: 2.6 } },
  { preset: "Ash Medium", branch: { children: { 0: 10 }, start: { 1: 0.14 } }, leaves: { size: 4.2 } },
  { preset: "Oak Medium", branch: { children: { 0: 9 }, start: { 1: 0.24 } }, leaves: { size: 3.8 } },
];
const TURNS = 8;
/** Angles over the horizontal the trees are seen from, in degrees. */
const RISES = [5, 32, 60, 88];
const CELL = 192;
/** Each pixel is the average of this many, squared. */
const FINER = 4;
/** Directions of the sky from which each leaf is looked at. */
const SKIES = 64;
const SKY_SIZE = 512;

const renderer = new THREE.WebGLRenderer({ antialias: false });
renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
const wait = (time) => new Promise((resolve) => setTimeout(resolve, time));

const vertexShader = `
out vec2 v_uv;
out vec3 v_normal;
out vec3 v_place;
void main() {
  v_uv = uv;
  v_normal = normalize(mat3(viewMatrix) * normal);
  v_place = position;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;
const depthShader = `
uniform sampler2D u_leaf;
uniform bool u_cut;
in vec2 v_uv;
out vec4 colour;
void main() {
  if (u_cut && texture(u_leaf, v_uv).a < 0.5) discard;
  colour = vec4(gl_FragCoord.z);
}`;
const pictureShader = `
precision highp sampler2DArray;
uniform sampler2D u_leaf;
uniform bool u_cut;
uniform sampler2DArray u_skies;
uniform mat4 u_toSkies[${SKIES}];
uniform vec3 u_centre;
uniform vec3 u_size;
uniform mat3 u_toView;
in vec2 v_uv;
in vec3 v_normal;
in vec3 v_place;
out vec4 colour;
void main() {
  vec4 leaf = texture(u_leaf, v_uv);
  if (u_cut && leaf.a < 0.5) discard;
  float open = 0.0;
  for (int i = 0; i < ${SKIES}; i++) {
    vec3 seen = (u_toSkies[i] * vec4(v_place, 1.0)).xyz * 0.5 + 0.5;
    open += step(seen.z - 0.012, texture(u_skies, vec3(seen.xy, float(i))).r);
  }
  // A crown is lit both like the volume it fills and like its leaves, whose sides make it look alive.
  vec3 crown = u_toView * normalize((v_place - u_centre) / u_size);
  vec3 normal = normalize(crown + 1.7 * v_normal * sign(v_normal.z + 0.0001));
  normal = normalize(vec3(normal.xy, max(normal.z, 0.05)));
  float shade = dot(leaf.rgb, vec3(0.21, 0.72, 0.07)) * (u_cut ? 1.0 : 0.5);
  colour = vec4(normal.xy * 0.5 + 0.5, shade * open / float(${SKIES}), 1.0);
}`;

function lookFrom(camera, centre, direction, away) {
  camera.up.set(0, 1, 0);
  camera.position.copy(centre).addScaledVector(direction, away);
  camera.lookAt(centre);
  camera.updateMatrixWorld();
}

async function bake() {
  const [width, height] = [TURNS * CELL, KINDS.length * RISES.length * CELL];
  const all = new Float32Array(width * height * 4);
  const shapes = [];
  for (const [kind, { preset, branch, leaves }] of KINDS.entries()) {
    const tree = new Tree();
    tree.loadPreset(preset);
    // In a wood, crowns are fuller and start lower than those of lone trees.
    for (const [setting, values] of Object.entries(branch)) Object.assign(tree.options.branch[setting], values);
    Object.assign(tree.options.leaves, leaves);
    tree.generate();
    // The pictures of the leaves take a moment to load.
    await wait(1500);
    const box = new THREE.Box3().setFromObject(tree);
    const size = box.getSize(new THREE.Vector3());
    const centre = box.getCenter(new THREE.Vector3());
    centre.x = centre.z = 0;
    const wide = 2 * Math.max(box.max.x, -box.min.x, box.max.z, -box.min.z);
    const side = 1.04 * Math.max(size.y, wide);
    shapes.push({ tall: size.y / side, wide: wide / side });
    console.log(preset, size.toArray().map(Math.round).join(" "), tree.leavesMesh.geometry.index.count / 3, "triangles of leaves");

    const scene = new THREE.Scene();
    const parts = [[tree.branchesMesh, false], [tree.leavesMesh, true]].map(([mesh, cut]) => {
      const own = new THREE.Mesh(mesh.geometry);
      own.frustumCulled = false;
      scene.add(own);
      return { own, uniforms: { u_leaf: { value: mesh.material.map }, u_cut: { value: cut } } };
    });
    const wear = (fragmentShader, uniforms = {}) => {
      for (const { own, uniforms: ours } of parts) own.material = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader, fragmentShader, uniforms: { ...ours, ...uniforms }, side: THREE.DoubleSide });
    };

    const radius = 0.75 * Math.hypot(size.y, wide);
    const camera = new THREE.OrthographicCamera(-radius, radius, radius, -radius, 0, 4 * radius);
    const skies = new THREE.WebGLArrayRenderTarget(SKY_SIZE, SKY_SIZE, SKIES, { format: THREE.RedFormat, type: THREE.FloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
    const toSkies = [];
    wear(depthShader);
    renderer.setClearColor(0xffffff, 1);
    for (let i = 0; i < SKIES; i++) {
      // Spread like the light that flat ground gets, on the golden spiral.
      const rise = Math.sqrt((i + 0.5) / SKIES);
      const turn = i * 2.399963;
      const flat = Math.sqrt(1 - rise * rise);
      lookFrom(camera, centre, new THREE.Vector3(Math.cos(turn) * flat, rise, Math.sin(turn) * flat), 2 * radius);
      toSkies.push(new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
      renderer.setRenderTarget(skies, i);
      renderer.clear();
      renderer.render(scene, camera);
    }

    renderer.setClearColor(0, 0);
    const picture = new THREE.WebGLRenderTarget(CELL * FINER, CELL * FINER, { type: THREE.FloatType });
    const eye = new THREE.OrthographicCamera(-side / 2, side / 2, side / 2, -side / 2, 0, 8 * side);
    const toView = new THREE.Matrix3();
    wear(pictureShader, {
      u_skies: { value: skies.texture }, u_toSkies: { value: toSkies }, u_centre: { value: centre.clone().setY(box.min.y + size.y * 0.45) },
      u_size: { value: new THREE.Vector3(wide / 2, size.y / 2, wide / 2) }, u_toView: { value: toView },
    });
    const pixels = new Float32Array((CELL * FINER) ** 2 * 4);
    for (const [row, degrees] of RISES.entries()) {
      for (let turn = 0; turn < TURNS; turn++) {
        const [angle, rise] = [(turn / TURNS) * 2 * Math.PI, (degrees * Math.PI) / 180];
        // Clockwise from the north, like the bearings of a map.
        lookFrom(eye, centre, new THREE.Vector3(Math.sin(angle) * Math.cos(rise), Math.sin(rise), -Math.cos(angle) * Math.cos(rise)), 4 * side);
        toView.setFromMatrix4(eye.matrixWorldInverse);
        renderer.setRenderTarget(picture);
        renderer.clear();
        renderer.render(scene, eye);
        renderer.readRenderTargetPixels(picture, 0, 0, CELL * FINER, CELL * FINER, pixels);
        const top = (kind * RISES.length + row) * CELL;
        for (let i = 0; i < pixels.length / 4; i++) {
          const [x, y] = [i % (CELL * FINER), Math.floor(i / (CELL * FINER))];
          const place = ((top + CELL - 1 - Math.floor(y / FINER)) * width + turn * CELL + Math.floor(x / FINER)) * 4;
          for (let part = 0; part < 4; part++) all[place + part] += pixels[i * 4 + part] / FINER ** 2;
        }
      }
    }
    for (const target of [skies, picture]) target.dispose();
  }

  const bytes = new Uint8ClampedArray(all.length);
  const perKind = all.length / KINDS.length;
  for (let first = 0; first < all.length; first += perKind) {
    let [sum, weight] = [0, 0];
    for (let i = first; i < first + perKind; i += 4) {
      sum += all[i + 2];
      weight += all[i + 3];
    }
    // Shades are relative to the average of their kind, as the colour comes from the map.
    const average = sum / weight;
    for (let i = first; i < first + perKind; i += 4) {
      const alpha = all[i + 3];
      // Around a tree, average values keep the smaller versions of the picture clean.
      const [x, y, shade] = [0.5, 0.5, average].map((usual, part) => (all[i + part] + usual * 0.001) / (alpha + 0.001));
      bytes.set([x * 255, y * 255, (shade / average) * 100, alpha * 255], i);
    }
  }
  let text = "";
  for (let i = 0; i < bytes.length; i += 32768) text += String.fromCharCode(...bytes.subarray(i, i + 32768));
  window.baked = { width, height, shapes, pixels: btoa(text) };
}

bake().catch((error) => {
  console.error(error.stack);
  window.failed = true;
});
