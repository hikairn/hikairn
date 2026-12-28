import type { Map as MapLibre } from "maplibre-gl";

/** Longest mean time between two pictures for a movement to look smooth, and the one that is then aimed at: most screens show one every 17 ms. */
const SMOOTH = 20;
const AIMED = 14;
/** Pictures timed together. The slowest does not count, as something may come in meanwhile. */
const TOGETHER = 10;
/** Time that does not count after a start or another size, as the pictures before are still being drawn, in milliseconds. */
const UNSTEADY = 300;
/** Share of the usual sharpness that is always kept. */
const COARSEST = 0.5;
/** Time without moving after which the picture is drawn with all its pixels, in milliseconds. */
const STILL = 250;

/**
 * Draws as many pixels as the graphics card can follow while the camera moves, whatever the device, then all of them once it is still.
 */
export function keepPace(map: MapLibre) {
  const full = map.getPixelRatio();
  let moving = full;
  let least = full * COARSEST;
  /** What the last change is compared with. */
  let before: { ratio: number; time: number } | null = null;
  /** Smooth groups of pictures in a row, and how many it takes to try with more pixels. */
  let smooth = 0;
  let patience = 5;
  let trying = false;
  let times: number[] = [];
  let last = 0;
  let steady = 0;
  const restart = () => {
    times = [];
    steady = performance.now() + UNSTEADY;
  };
  let still: ReturnType<typeof setTimeout>;
  let wanted = full;
  let frame = 0;

  const judge = (time: number) => {
    const past = before;
    before = null;
    if (past && time > 0.9 * past.time) {
      // Something else than pixels is slow, so the picture stays sharp for the rest of the movement.
      moving = least = past.ratio;
    } else if (time > SMOOTH) {
      if (trying) patience *= 2;
      trying = false;
      smooth = 0;
      if (moving <= least) return;
      before = { ratio: moving, time };
      // The time follows the number of pixels, which is the square of the ratio.
      moving = Math.max(least, moving * Math.sqrt(AIMED / time));
    } else if (moving < full && ++smooth >= patience) {
      smooth = 0;
      trying = true;
      moving = Math.min(full, moving * 1.15);
    }
  };

  /** Another size clears the screen, so it is drawn again before anyone sees it. */
  const drawAt = (ratio: number) => {
    wanted = ratio;
    if (frame || map.getPixelRatio() === wanted) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      // The public way also stops the gesture of the user.
      map._overridePixelRatio = wanted;
      map._resizeInternal();
      map.redraw();
      restart();
    });
  };

  map.on("movestart", () => {
    clearTimeout(still);
    restart();
  });
  map.on("moveend", () => {
    least = full * COARSEST;
    clearTimeout(still);
    still = setTimeout(() => drawAt(full), STILL);
  });
  map.on("render", () => {
    if (!map.isMoving()) return;
    const now = performance.now();
    if (last > steady) times.push(now - last);
    last = now;
    if (times.length === TOGETHER) {
      judge((times.reduce((sum, time) => sum + time, 0) - Math.max(...times)) / (TOGETHER - 1));
      times = [];
    }
    drawAt(moving);
  });
  map.once("remove", () => {
    clearTimeout(still);
    cancelAnimationFrame(frame);
  });
}
