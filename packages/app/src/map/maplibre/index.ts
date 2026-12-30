import type { IControl, Map as MapLibre } from "maplibre-gl";
import { keepWhole, paintLittle, prepareIcons } from "./detail.ts";
import { hearLess, scrollEvenly, stayAbove } from "./gestures.ts";
import { askAgain, keepCoarser } from "./tiles.ts";

export { keepDetail } from "./detail.ts";

/** Puts a control in a place of ours, rather than in a corner of the map, which knows nothing of the rest of the screen. */
export function hang(map: MapLibre, control: IControl, place: HTMLElement) {
  const element = control.onAdd(map);
  place.append(element);
  map.once("remove", () => control.onRemove(map));
  return element;
}

/** All that the app changes inside MapLibre, which has no setting for it. To check at each new version, with `Surface` in the engine. */
export function adapt(map: MapLibre) {
  stayAbove(map);
  hearLess(map);
  scrollEvenly(map);
  keepCoarser(map);
  askAgain(map);
  paintLittle(map);
  keepWhole(map);
  prepareIcons(map);
  // The scene has its own sky, and these would be drawn for nothing, over the whole screen.
  map.painter.drawFunctions = { ...map.painter.drawFunctions, sky: () => {}, atmosphere: () => {} };
}
