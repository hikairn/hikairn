import type { Map as MapLibre } from "maplibre-gl";

/** Longest time between two pictures for a movement to look smooth, and the one that is then aimed at, in milliseconds. */
const SMOOTH = 25;
const AIMED = 20;
/** Pictures timed together, as the graphics card draws them in bursts, and groups of them of which the middle one counts. */
const TOGETHER = 10;
const GROUPS = 5;
/** Pixels drawn for each point of the screen, at least. */
const COARSEST = 1;

/** Draws fewer pixels when the graphics card is too slow to follow the camera, whatever the device. */
export function keepPace(map: MapLibre) {
  let groups: number[] = [];
  let pictures = 0;
  let start = 0;
  const restart = () => {
    pictures = 0;
    start = performance.now();
  };
  map.on("movestart", restart);
  map.on("render", () => {
    if (!map.isMoving() || ++pictures < TOGETHER) return;
    groups.push((performance.now() - start) / TOGETHER);
    restart();
    if (groups.length < GROUPS) return;
    const time = groups.sort((a, b) => a - b)[Math.floor(GROUPS / 2)];
    groups = [];
    const ratio = map.getPixelRatio();
    // The time follows the number of pixels, which is the square of the ratio.
    if (time > SMOOTH && ratio > COARSEST) map.setPixelRatio(Math.max(COARSEST, ratio * Math.sqrt(AIMED / time)));
  });
}
