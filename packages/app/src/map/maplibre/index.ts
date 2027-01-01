import type { IControl, Map as MapLibre, PaddingOptions } from "maplibre-gl";
import { keepWhole, paintLittle, prepareIcons } from "./detail.ts";
import { hearLess, holdGround, holdMiddle, scrollEvenly, stayAbove } from "./gestures.ts";
import { askAgain, keepCoarser } from "./tiles.ts";

export { keepDetail } from "./detail.ts";
export { OURS } from "./gestures.ts";

/** Puts a control in an element of the app. MapLibre can only put it in a corner of the map. */
export function hang(map: MapLibre, control: IControl, place: HTMLElement) {
  const element = control.onAdd(map);
  place.append(element);
  map.once("remove", () => control.onRemove(map));
  return element;
}

/**
 * All that the app changes inside MapLibre, which has no setting for it. To check at each new
 * version, with `Surface` in the engine.
 */
export function adapt(map: MapLibre, covered: () => Required<PaddingOptions>) {
  stayAbove(map);
  holdMiddle(map, covered);
  holdGround(map);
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
