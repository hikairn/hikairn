import { fillIn } from "@hikairn/engine";
import { FORECAST, hourOf, isFresh, type LayerName, numbersOf, startOf } from "@hikairn/forecast";
import { find } from "./fetch.ts";
import { once } from "./memory.ts";
import { OWN } from "./sources.ts";
import { pixelsOf } from "./webp.ts";

/** It is asked for again each hour, as a new forecast takes the place of the last one. */
const loadFile = once(
  async (hour: number, layer: LayerName, step: number, z: number, x: number, y: number) => {
    const response = await find(OWN.forecast + fillIn(FORECAST, { layer, step, z, x, y }));
    const file = response && (await pixelsOf(response));
    // One that was kept too long counts as a failure, so that it is asked for again.
    if (file && !isFresh(file, hour)) throw new Error("This forecast is too old.");
    return file;
  },
);

const loadNow = (...about: [layer: LayerName, step: number, z: number, x: number, y: number]) =>
  loadFile(hourOf(Date.now()), ...about);

/** What a layer says of the samples of a tile for a step, or `null` where nobody knows. */
export async function loadTile(...about: Parameters<typeof loadNow>) {
  const file = await loadNow(...about);
  return file && numbersOf(about[0], file);
}

/** Hour when the forecast of a tile starts. */
export async function loadStart(...about: Parameters<typeof loadNow>) {
  const file = await loadNow(...about);
  return file && startOf(file);
}
