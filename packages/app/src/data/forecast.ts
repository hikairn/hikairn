import { FORECAST, hourOf, isFresh, type LayerName, numbersOf, open } from "@hikairn/forecast";
import { find, once } from "./fetch.ts";
import { tileUrl } from "./sources.ts";

/** It is asked for again each hour, as a new forecast takes the place of the last one. */
const loadFile = once(async (hour: number, layer: LayerName, step: number, z: number, x: number, y: number) => {
  const response = await find(location.origin + tileUrl(FORECAST.replace("{layer}", layer).replace("{step}", String(step)), z, x, y));
  const file = response && await open(response.body!);
  // One that was kept too long counts as a failure, so that it is asked for again.
  if (file && !isFresh(layer, file, hour)) throw new Error("This forecast is too old.");
  return file;
});

/** What a layer says of the samples of a tile for a step, or `null` where nobody knows. */
export async function loadTile(layer: LayerName, step: number, z: number, x: number, y: number) {
  const file = await loadFile(hourOf(Date.now()), layer, step, z, x, y);
  return file && numbersOf(layer, file);
}
