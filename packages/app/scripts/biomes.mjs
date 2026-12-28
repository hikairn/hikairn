// Makes src/data/biomes.webp from pictures of the Earth, NASA Blue Marble as served by Mapterhorn: node scripts/biomes.mjs
// Red is how much grows in a place, green how much it is a desert, blue how much it is under ice. The rest is bare ground.
import sharp from "sharp";

const ZOOM = 3;
const TILE = 512;
const SIZE = 2048;
const SIDE = TILE * 2 ** ZOOM;

const ramp = (from, to, value) => Math.min(Math.max((value - from) / (to - from), 0), 1);

const tiles = await Promise.all(Array.from({ length: 4 ** ZOOM }, async (_, i) => {
  const [x, y] = [i % 2 ** ZOOM, i >> ZOOM];
  const response = await fetch(`https://tiles.mapterhorn.com/imagery/${ZOOM}/${x}/${y}.webp`);
  if (!response.ok) throw new Error(`${response.status} for ${response.url}`);
  return { input: Buffer.from(await response.arrayBuffer()), left: x * TILE, top: y * TILE };
}));
const earth = await sharp({ create: { width: SIDE, height: SIDE, channels: 3, background: "#000" } }).composite(tiles).removeAlpha().raw().toBuffer();

const kinds = new Float32Array(SIDE * SIDE * 4);
for (let i = 0; i < SIDE * SIDE; i++) {
  const [red, green, blue] = earth.subarray(i * 3, i * 3 + 3);
  const sum = red + green + blue + 1;
  // Water is blue, unless it is ice.
  if (blue > red + 4 && sum < 600) continue;
  const ice = ramp(0.075, 0.03, (red - blue) / sum) * ramp(330, 560, sum);
  const plants = ramp(0.04, 0.2, (2 * green - red - blue) / sum) * (1 - ice);
  kinds.set([plants, ramp(300, 480, sum) * (1 - plants) * (1 - ice), ice, 1], i * 4);
}

/** Mean around each pixel, along rows and then columns. The sea counts for nothing, so that land keeps its colour up to the shore. */
function spread(from, reach) {
  let source = from;
  for (const [step, line] of [[1, SIDE], [SIDE, 1]]) {
    const next = new Float32Array(source.length);
    for (let row = 0; row < SIDE; row++) {
      for (let part = 0; part < 4; part++) {
        const at = (i) => (row * line + Math.min(Math.max(i, 0), SIDE - 1) * step) * 4 + part;
        let sum = 0;
        for (let i = -reach; i <= reach; i++) sum += source[at(i)];
        for (let i = 0; i < SIDE; i++) {
          next[at(i)] = sum / (2 * reach + 1);
          sum += source[at(i + reach + 1)] - source[at(i - reach)];
        }
      }
    }
    source = next;
  }
  return source;
}
const near = spread(spread(kinds, 2), 2);
const far = spread(spread(kinds, 24), 24);

const step = SIDE / SIZE;
const picture = new Uint8Array(SIZE * SIZE * 3);
for (let i = 0; i < SIZE * SIZE; i++) {
  const at = ((Math.floor(i / SIZE) * SIDE + (i % SIZE)) * step) * 4;
  for (let part = 0; part < 3; part++) {
    const [value, weight] = [near[at + part] + 0.001 * far[at + part], near[at + 3] + 0.001 * far[at + 3]];
    picture[i * 3 + part] = weight ? Math.round((255 * value) / weight) : 0;
  }
}
const { size } = await sharp(picture, { raw: { width: SIZE, height: SIZE, channels: 3 } }).webp({ quality: 80, smartSubsample: true })
  .toFile(new URL("../src/data/biomes.webp", import.meta.url).pathname.replace(/^\/(\w:)/, "$1"));
console.log(`${Math.round(size / 1024)} kB`);
