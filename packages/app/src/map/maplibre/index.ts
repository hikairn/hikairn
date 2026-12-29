import type { Map as MapLibre } from "maplibre-gl";
import { paintLittle } from "./detail.ts";
import { stayAbove } from "./gestures.ts";
import { keepCoarser } from "./tiles.ts";

export { keepDetail } from "./detail.ts";

/** All that the app changes inside MapLibre, which has no setting for it. To check at each new version, with `Surface` in the engine. */
export function adapt(map: MapLibre) {
  stayAbove(map);
  keepCoarser(map);
  paintLittle(map);
  // The scene has its own sky, and these would be drawn for nothing, over the whole screen.
  map.painter.drawFunctions = { ...map.painter.drawFunctions, sky: () => {}, atmosphere: () => {} };
}
